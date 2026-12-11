import type { SQLiteDatabase } from 'expo-sqlite';

async function getLastReviewedDayId(
  db: SQLiteDatabase,
  cycleId: number
): Promise<number | null> {
  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM days
     WHERE cycle_id = ? AND reviewed_at IS NOT NULL AND pool_after_review IS NOT NULL
     ORDER BY date DESC LIMIT 1`,
    [cycleId]
  );
  return row?.id ?? null;
}

// No reviewed day means the budget is recomputed from raw rows on every read,
// so there is no snapshot to keep in sync and the change is a no-op.
export async function addToPoolSnapshot(
  db: SQLiteDatabase,
  cycleId: number,
  amount: number
): Promise<void> {
  if (amount <= 0) return;
  const dayId = await getLastReviewedDayId(db, cycleId);
  if (dayId === null) return;
  await db.runAsync(
    'UPDATE days SET pool_after_review = pool_after_review + ? WHERE id = ?',
    [amount, dayId]
  );
}

// Clamped at 0 so the stored snapshot can never go negative, even if a
// release is undone out of order.
export async function subtractFromPoolSnapshot(
  db: SQLiteDatabase,
  cycleId: number,
  amount: number
): Promise<void> {
  if (amount <= 0) return;
  const dayId = await getLastReviewedDayId(db, cycleId);
  if (dayId === null) return;
  await db.runAsync(
    'UPDATE days SET pool_after_review = MAX(0, pool_after_review - ?) WHERE id = ?',
    [amount, dayId]
  );
}
