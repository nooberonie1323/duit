import { toDateStr } from '@/lib/db';
import { getActiveCycle } from '@/services/cycleService';
import { subtractFromPoolSnapshot } from '@/services/poolSnapshotService';
import { getSavingsBalance, recordSavingsMovement } from '@/services/savingsService';
import type { SQLiteDatabase } from 'expo-sqlite';

export type ReservationCreateSource = 'pool' | 'savings';

export interface CreateSingleSourceReservationInput {
  cycleId: number;
  name: string;
  amount: number;
  sourceType: ReservationCreateSource;
}

const NAME_MAX_LENGTH = 40;
const MONEY_EPSILON = 0.005;

// Creates a mid-cycle reservation funded by exactly one source: the budget
// pool or savings. The whole insert, the source adjustment and the funding
// audit row are applied in one transaction so a reservation can never exist
// without its funding record.
export async function createSingleSourceReservation(
  db: SQLiteDatabase,
  input: CreateSingleSourceReservationInput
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

    if (input.sourceType === 'savings') {
      const savingsBalance = await getSavingsBalance(db);
      const availableSavings = Math.max(
        0,
        Math.min(savingsBalance, activeCycle.cycle.savings)
      );
      if (input.amount > availableSavings + MONEY_EPSILON) {
        throw new Error('That is more than your available savings');
      }

      const insertResult = await db.runAsync(
        'INSERT INTO reservations (cycle_id, name, amount) VALUES (?, ?, ?)',
        [input.cycleId, name, input.amount]
      );
      const reservationId = insertResult.lastInsertRowId;

      await db.runAsync(
        'UPDATE cycles SET savings = savings - ? WHERE id = ?',
        [input.amount, input.cycleId]
      );
      await recordSavingsMovement(db, {
        cycleId: input.cycleId,
        type: 'withdrawal',
        amount: -input.amount,
        note: `Reserved for ${name}`,
      });

      await db.runAsync(
        `INSERT INTO reservation_funding (reservation_id, source_type, source_reservation_id, amount)
         VALUES (?, ?, NULL, ?)`,
        [reservationId, input.sourceType, input.amount]
      );

      await db.execAsync('COMMIT');
      return reservationId;
    }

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
      [input.cycleId, toDateStr(new Date())]
    );
    const availablePool = Math.max(0, activeCycle.leftInCycle - (todaySpend?.total ?? 0));
    if (input.amount > availablePool + MONEY_EPSILON) {
      throw new Error('That is more than the available budget pool');
    }

    const insertResult = await db.runAsync(
      'INSERT INTO reservations (cycle_id, name, amount) VALUES (?, ?, ?)',
      [input.cycleId, name, input.amount]
    );
    const reservationId = insertResult.lastInsertRowId;

    await subtractFromPoolSnapshot(db, input.cycleId, input.amount);

    await db.runAsync(
      `INSERT INTO reservation_funding (reservation_id, source_type, source_reservation_id, amount)
       VALUES (?, ?, NULL, ?)`,
      [reservationId, input.sourceType, input.amount]
    );

    await db.execAsync('COMMIT');
    return reservationId;
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}
