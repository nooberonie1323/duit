import { toDateStr } from '@/lib/db';
import { getActiveCycle } from '@/services/cycleService';
import { subtractFromPoolSnapshot } from '@/services/poolSnapshotService';
import { getSavingsBalance, recordSavingsMovement } from '@/services/savingsService';
import type { SQLiteDatabase } from 'expo-sqlite';

export type ReservationCreateSource = 'pool' | 'savings';
export type ReservationFundingSourceType = 'pool' | 'savings' | 'reservation';

export interface CreateSingleSourceReservationInput {
  cycleId: number;
  name: string;
  amount: number;
  sourceType: ReservationCreateSource;
}

export interface ReservationFundingLineInput {
  sourceType: ReservationFundingSourceType;
  sourceReservationId?: number | null;
  amount: number;
}

export interface CreateFundedReservationInput {
  cycleId: number;
  name: string;
  amount: number;
  funding: ReservationFundingLineInput[];
}

const NAME_MAX_LENGTH = 40;
const MONEY_EPSILON = 0.005;

interface CombinedFundingLine {
  sourceType: ReservationFundingSourceType;
  sourceReservationId: number | null;
  amount: number;
}

interface ReservationFundingSource {
  id: number;
  cycle_id: number;
  amount: number;
  deleted_at: string | null;
  archived_at: string | null;
  is_loan_linked: number;
  spent: number;
  released: number;
}

// Duplicate lines for the same source are combined before validation so a
// source is only validated and applied once, for the combined total.
function combineFundingLines(funding: ReservationFundingLineInput[]): CombinedFundingLine[] {
  const combined = new Map<string, CombinedFundingLine>();

  for (const line of funding) {
    if (!Number.isFinite(line.amount) || line.amount <= 0) {
      throw new Error('Enter a valid amount greater than 0');
    }
    if (line.sourceType === 'reservation') {
      if (
        line.sourceReservationId === undefined ||
        line.sourceReservationId === null ||
        !Number.isInteger(line.sourceReservationId) ||
        line.sourceReservationId <= 0
      ) {
        throw new Error('A valid source reservation is required');
      }
    }
    const sourceReservationId: number | null =
      line.sourceType === 'reservation' && line.sourceReservationId !== undefined
        ? line.sourceReservationId
        : null;
    const key =
      line.sourceType === 'reservation'
        ? `reservation:${line.sourceReservationId}`
        : line.sourceType;
    const existing = combined.get(key);
    if (existing) {
      existing.amount += line.amount;
    } else {
      combined.set(key, {
        sourceType: line.sourceType,
        sourceReservationId,
        amount: line.amount,
      });
    }
  }

  return Array.from(combined.values());
}

function assertFundingTotalMatches(
  fundingLines: CombinedFundingLine[],
  reservationAmount: number
): void {
  const fundingTotal = fundingLines.reduce((sum, line) => sum + line.amount, 0);
  if (Math.abs(fundingTotal - reservationAmount) > MONEY_EPSILON) {
    throw new Error('Funding must add up to the reservation amount');
  }
}

async function getAvailablePool(
  db: SQLiteDatabase,
  cycleId: number,
  leftInCycle: number
): Promise<number> {
  // Today's unreviewed spends are not part of the stored pool yet, so they
  // have to be subtracted before deciding how much can be reserved.
  const todaySpend = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(e.amount), 0) as total
     FROM entries e
     JOIN days d ON e.day_id = d.id
     WHERE d.cycle_id = ?
       AND d.date = ?
       AND e.type = 'spend'
       AND e.staged = 1`,
    [cycleId, toDateStr(new Date())]
  );
  return Math.max(0, leftInCycle - (todaySpend?.total ?? 0));
}

async function getReservationSource(
  db: SQLiteDatabase,
  sourceReservationId: number
): Promise<ReservationFundingSource | null> {
  const source = await db.getFirstAsync<ReservationFundingSource>(
    `SELECT r.id, r.cycle_id, r.amount, r.deleted_at, r.archived_at,
            CASE WHEN EXISTS (
              SELECT 1 FROM loan_repayment_records lrr WHERE lrr.reservation_id = r.id
            ) THEN 1 ELSE 0 END as is_loan_linked,
            COALESCE(SUM(CASE WHEN rt.type = 'spend' THEN rt.amount ELSE 0 END), 0) as spent,
            COALESCE(SUM(CASE WHEN rt.type = 'release' THEN rt.amount ELSE 0 END), 0) as released
     FROM reservations r
     LEFT JOIN reservation_transactions rt
       ON rt.reservation_id = r.id AND rt.voided_at IS NULL
     WHERE r.id = ?
     GROUP BY r.id`,
    [sourceReservationId]
  );
  return source ?? null;
}

// Creates a mid-cycle reservation funded by one or more sources: the budget
// pool, savings, or other active reservations in the same cycle. All validation
// happens before any write, and the insert, source adjustments and funding
// audit rows are applied in one transaction so a reservation can never exist
// without its funding records.
export async function createFundedReservation(
  db: SQLiteDatabase,
  input: CreateFundedReservationInput
): Promise<number> {
  const name = input.name.trim();
  if (!name) {
    throw new Error('Reservation name is required');
  }
  if (name.length > NAME_MAX_LENGTH) {
    throw new Error(`Reservation name must be ${NAME_MAX_LENGTH} characters or fewer`);
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Enter a valid amount greater than 0');
  }
  if (!input.funding.length) {
    throw new Error('Funding must add up to the reservation amount');
  }

  const fundingLines = combineFundingLines(input.funding);
  assertFundingTotalMatches(fundingLines, input.amount);

  await db.execAsync('BEGIN');
  try {
    const activeCycle = await getActiveCycle(db);
    if (!activeCycle) {
      throw new Error('There is no active cycle');
    }
    if (activeCycle.cycle.id !== input.cycleId) {
      throw new Error('The active cycle has changed — reopen and try again');
    }

    const duplicate = await db.getFirstAsync<{ id: number }>(
      `SELECT id FROM reservations
       WHERE cycle_id = ?
         AND deleted_at IS NULL
         AND archived_at IS NULL
         AND LOWER(TRIM(name)) = LOWER(?)
       LIMIT 1`,
      [input.cycleId, name]
    );
    if (duplicate) {
      throw new Error(`A reservation named "${name}" already exists`);
    }

    const poolLine = fundingLines.find((line) => line.sourceType === 'pool');
    if (poolLine) {
      const availablePool = await getAvailablePool(
        db,
        input.cycleId,
        activeCycle.leftInCycle
      );
      if (poolLine.amount > availablePool + MONEY_EPSILON) {
        throw new Error('That is more than the available budget pool');
      }
    }

    const savingsLine = fundingLines.find((line) => line.sourceType === 'savings');
    if (savingsLine) {
      const savingsBalance = await getSavingsBalance(db);
      const availableSavings = Math.max(
        0,
        Math.min(savingsBalance, activeCycle.cycle.savings)
      );
      if (savingsLine.amount > availableSavings + MONEY_EPSILON) {
        throw new Error('That is more than your available savings');
      }
    }

    const reservationSources: Array<{
      line: CombinedFundingLine;
      source: ReservationFundingSource;
    }> = [];
    for (const line of fundingLines) {
      if (line.sourceType !== 'reservation') continue;
      const sourceReservationId = line.sourceReservationId;
      if (sourceReservationId === null) {
        throw new Error('A valid source reservation is required');
      }
      const source = await getReservationSource(db, sourceReservationId);
      if (!source || source.cycle_id !== input.cycleId) {
        throw new Error('That source reservation is not available');
      }
      if (source.deleted_at !== null || source.archived_at !== null) {
        throw new Error('That source reservation is not available');
      }
      if (source.is_loan_linked === 1) {
        throw new Error('Loan-payment reservations cannot be used as funding sources');
      }
      const available = Math.max(0, source.amount - source.spent - source.released);
      if (line.amount > available + MONEY_EPSILON) {
        throw new Error('That is more than the source reservation has available');
      }
      reservationSources.push({ line, source });
    }

    // Every source has been validated, so the writes below can proceed.
    const insertResult = await db.runAsync(
      'INSERT INTO reservations (cycle_id, name, amount) VALUES (?, ?, ?)',
      [input.cycleId, name, input.amount]
    );
    const reservationId = insertResult.lastInsertRowId;

    if (poolLine) {
      await subtractFromPoolSnapshot(db, input.cycleId, poolLine.amount);
    }

    if (savingsLine) {
      await db.runAsync(
        'UPDATE cycles SET savings = savings - ? WHERE id = ?',
        [savingsLine.amount, input.cycleId]
      );
      await recordSavingsMovement(db, {
        cycleId: input.cycleId,
        type: 'withdrawal',
        amount: -savingsLine.amount,
        note: `Reserved for ${name}`,
      });
    }

    for (const { line, source } of reservationSources) {
      // Validation guarantees the reduced amount never drops below the
      // amount already spent or released from the source reservation.
      await db.runAsync(
        'UPDATE reservations SET amount = amount - ? WHERE id = ?',
        [line.amount, source.id]
      );
    }

    for (const line of fundingLines) {
      await db.runAsync(
        `INSERT INTO reservation_funding (reservation_id, source_type, source_reservation_id, amount)
         VALUES (?, ?, ?, ?)`,
        [reservationId, line.sourceType, line.sourceReservationId, line.amount]
      );
    }

    await db.execAsync('COMMIT');
    return reservationId;
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}

// Creates a reservation funded by exactly one source: the budget pool or
// savings. Kept as a thin wrapper so existing callers keep their behaviour.
export async function createSingleSourceReservation(
  db: SQLiteDatabase,
  input: CreateSingleSourceReservationInput
): Promise<number> {
  return createFundedReservation(db, {
    cycleId: input.cycleId,
    name: input.name,
    amount: input.amount,
    funding: [
      {
        sourceType: input.sourceType,
        sourceReservationId: null,
        amount: input.amount,
      },
    ],
  });
}
