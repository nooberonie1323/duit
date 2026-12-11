import { toDateStr } from '@/lib/db';
import { addToPoolSnapshot } from '@/services/poolSnapshotService';
import { setOpeningSavingsBalance } from '@/services/savingsService';
import type { SQLiteDatabase } from 'expo-sqlite';

export interface CycleRow {
  id: number;
  start_date: string;
  end_date: string;
  income: number;
  already_spent: number;
  savings: number;
  budget_alert: number;
  start_from_today: number;
  pool_leftover: number;
  model_version: number;
  created_at: string;
}

export interface ReservationRow {
  id: number;
  cycle_id: number;
  name: string;
  amount: number;
  spent: number;
  released: number;
  archived_at: string | null;
  deleted_at: string | null;
}

export interface CreateCycleInput {
  startDate: Date;
  endDate: Date;
  income: number;
  alreadySpent: number;
  savings: number;
  budgetAlert: number;
  startFromToday: boolean;
  poolLeftover: number;
  reservations: Array<{ name: string; amount: number }>;
}

export interface ActiveCycleData {
  cycle: CycleRow;
  reservations: ReservationRow[];
  pool: number;
  reservationsTotal: number;
  dailyBudget: number;
  daysLeft: number;
  dayOfCycle: number;
  totalDays: number;
  leftInCycle: number;
  activeDays: number;
}

export async function deleteReservation(
  db: SQLiteDatabase,
  reservationId: number
): Promise<void> {
  await db.execAsync('BEGIN');
  try {
    const reservation = await db.getFirstAsync<{ cycle_id: number; amount: number }>(
      'SELECT cycle_id, amount FROM reservations WHERE id = ?',
      [reservationId]
    );
    if (!reservation) {
      await db.execAsync('COMMIT');
      return;
    }

    const releasedRow = await db.getFirstAsync<{ released: number }>(
      `SELECT COALESCE(SUM(amount), 0) as released
       FROM reservation_transactions
       WHERE reservation_id = ? AND type = 'release' AND voided_at IS NULL`,
      [reservationId]
    );
    const released = releasedRow?.released ?? 0;
    const remaining = Math.max(0, reservation.amount - released);

    // For a reviewed cycle the budget snapshot must be credited with the
    // unspent money; for an unreviewed cycle removing the row is enough
    // because the budget is recomputed from raw rows.
    await addToPoolSnapshot(db, reservation.cycle_id, remaining);

    await db.runAsync('DELETE FROM reservations WHERE id = ?', [reservationId]);
    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}

export async function createCycle(db: SQLiteDatabase, input: CreateCycleInput): Promise<number> {
  let cycleId = 0;
  await db.execAsync('BEGIN');
  try {
    const result = await db.runAsync(
      `INSERT INTO cycles (start_date, end_date, income, already_spent, savings, budget_alert, start_from_today, pool_leftover, model_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2)`,
      [
        toDateStr(input.startDate),
        toDateStr(input.endDate),
        input.income,
        input.alreadySpent,
        input.savings,
        input.budgetAlert,
        input.startFromToday ? 1 : 0,
        input.poolLeftover,
      ]
    );
    cycleId = result.lastInsertRowId;
    for (const r of input.reservations) {
      await db.runAsync(
        'INSERT INTO reservations (cycle_id, name, amount) VALUES (?, ?, ?)',
        [cycleId, r.name, r.amount]
      );
    }
    // First cycle: the savings chosen during onboarding is the opening balance.
    await setOpeningSavingsBalance(
      db,
      cycleId,
      input.savings,
      'Savings set at setup'
    );
    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
  return cycleId;
}

export async function getActiveCycle(db: SQLiteDatabase): Promise<ActiveCycleData | null> {
  const cycle = await db.getFirstAsync<CycleRow>(
    'SELECT * FROM cycles ORDER BY id DESC LIMIT 1'
  );
  if (!cycle) return null;

  // Deleted reservations are excluded from money totals entirely. Archived ones
  // stay in the total because their spent portion must not silently return to the
  // budget (their remaining release happens in a later phase).
  const reservationRows = await db.getAllAsync<ReservationRow>(
    `SELECT r.id, r.cycle_id, r.name, r.amount, r.archived_at, r.deleted_at,
            COALESCE(SUM(CASE WHEN rt.type = 'spend' THEN rt.amount ELSE 0 END), 0) as spent,
            COALESCE(SUM(CASE WHEN rt.type = 'release' THEN rt.amount ELSE 0 END), 0) as released
     FROM reservations r
     LEFT JOIN reservation_transactions rt ON rt.reservation_id = r.id AND rt.voided_at IS NULL
     WHERE r.cycle_id = ?
     GROUP BY r.id`,
    [cycle.id]
  );

  const reservations = reservationRows.filter(
    row => row.deleted_at === null && row.archived_at === null
  );
  const reservationsTotal = reservationRows
    .filter(row => row.deleted_at === null)
    .reduce((s, r) => s + (r.amount - r.released), 0);
  const pool = cycle.income - cycle.already_spent + cycle.pool_leftover;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const endDate = new Date(`${cycle.end_date}T12:00:00`);
  endDate.setHours(0, 0, 0, 0);
  const startDate = new Date(`${cycle.start_date}T12:00:00`);
  startDate.setHours(0, 0, 0, 0);

  const msPerDay = 86400000;
  const daysAfterToday = Math.max(0, Math.round((endDate.getTime() - today.getTime()) / msPerDay));
  const totalDays = Math.round((endDate.getTime() - startDate.getTime()) / msPerDay);
  const dayOfCycle = Math.round((today.getTime() - startDate.getTime()) / msPerDay) + 1;

  const activeDaysRow = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT d.id) as count FROM days d JOIN entries e ON e.day_id = d.id WHERE d.cycle_id = ?`,
    [cycle.id]
  );
  const activeDays = activeDaysRow?.count ?? 0;

  // Check if there's a reviewed day — if so, use pool_after_review for remaining calc
  const lastReview = await db.getFirstAsync<{ pool_after_review: number; date: string }>(
    'SELECT pool_after_review, date FROM days WHERE cycle_id = ? AND reviewed_at IS NOT NULL ORDER BY date DESC LIMIT 1',
    [cycle.id]
  );

  let dailyBudget: number;
  let leftInCycle: number;

  if (lastReview && lastReview.pool_after_review !== null) {
    const divisor = daysAfterToday + 1 > 0 ? daysAfterToday + 1 : 1;
    dailyBudget = lastReview.pool_after_review / divisor;
    leftInCycle = lastReview.pool_after_review;
  } else {
    const divisor = cycle.start_from_today ? daysAfterToday + 1 : daysAfterToday;
    const effectiveDivisor = divisor > 0 ? divisor : 1;
    dailyBudget = (pool - cycle.savings - reservationsTotal) / effectiveDivisor;
    leftInCycle = pool - cycle.savings - reservationsTotal;
  }

  return {
    cycle,
    reservations,
    pool,
    reservationsTotal,
    dailyBudget,
    daysLeft: daysAfterToday + 1,
    dayOfCycle: Math.max(1, dayOfCycle),
    totalDays: totalDays + 1,
    leftInCycle,
    activeDays,
  };
}

export async function getCycleTotalSpent(db: SQLiteDatabase, cycleId: number): Promise<number> {
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(e.amount), 0) as total
     FROM entries e JOIN days d ON e.day_id = d.id
     WHERE d.cycle_id = ?`,
    [cycleId]
  );
  return row?.total ?? 0;
}
