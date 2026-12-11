import { addToPoolSnapshot, subtractFromPoolSnapshot } from '@/services/poolSnapshotService';
import type { SQLiteDatabase } from 'expo-sqlite';

export type ReservationTransactionType = 'spend' | 'release';

export interface ReservationTransactionRow {
  id: number;
  reservation_id: number;
  type: ReservationTransactionType;
  amount: number;
  note: string | null;
  created_at: string;
  voided_at: string | null;
}

export async function getReservationTransactions(
  db: SQLiteDatabase,
  reservationId: number
): Promise<ReservationTransactionRow[]> {
  return db.getAllAsync<ReservationTransactionRow>(
    'SELECT * FROM reservation_transactions WHERE reservation_id = ? AND voided_at IS NULL ORDER BY id DESC',
    [reservationId]
  );
}

export async function addReservationTransaction(
  db: SQLiteDatabase,
  cycleId: number,
  reservationId: number,
  type: ReservationTransactionType,
  amount: number,
  note: string
): Promise<void> {
  await db.execAsync('BEGIN');
  try {
    await db.runAsync(
      'INSERT INTO reservation_transactions (reservation_id, type, amount, note) VALUES (?, ?, ?, ?)',
      [reservationId, type, amount, note.trim() || null]
    );
    if (type === 'release') {
      // A release returns reserved money to the budget pool, so a reviewed
      // cycle's snapshot must grow by the same amount.
      await addToPoolSnapshot(db, cycleId, amount);
    }
    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}

export async function deleteLastTransaction(
  db: SQLiteDatabase,
  cycleId: number,
  reservationId: number
): Promise<void> {
  const last = await db.getFirstAsync<ReservationTransactionRow>(
    'SELECT * FROM reservation_transactions WHERE reservation_id = ? AND voided_at IS NULL ORDER BY id DESC LIMIT 1',
    [reservationId]
  );
  if (!last) return;

  await db.execAsync('BEGIN');
  try {
    await db.runAsync('DELETE FROM reservation_transactions WHERE id = ?', [last.id]);
    if (last.type === 'release') {
      // Undoing a release takes the money back out of the pool, so the
      // snapshot shrinks by the same amount. Spend rows never touch it.
      await subtractFromPoolSnapshot(db, cycleId, last.amount);
    }
    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}
