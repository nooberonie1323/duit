import type { SQLiteDatabase } from 'expo-sqlite';
import { addToPoolSnapshot } from '@/services/poolSnapshotService';
import { recordSavingsMovement } from '@/services/savingsService';

export type DeleteDestination = 'pool' | 'savings';

interface ReservationForDelete {
  cycle_id: number;
  name: string;
  amount: number;
  deleted_at: string | null;
}

// Soft-deletes a reservation and moves its unused money to the chosen
// destination, writing one audit row so the delete can be reviewed later.
export async function deleteReservation(
  db: SQLiteDatabase,
  reservationId: number,
  destination: DeleteDestination
): Promise<void> {
  await db.execAsync('BEGIN');
  try {
    const reservation = await db.getFirstAsync<ReservationForDelete>(
      'SELECT cycle_id, name, amount, deleted_at FROM reservations WHERE id = ?',
      [reservationId]
    );
    if (!reservation || reservation.deleted_at !== null) {
      await db.execAsync('COMMIT');
      return;
    }

    const totals = await db.getFirstAsync<{ spent: number; released: number }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'spend' THEN amount ELSE 0 END), 0) as spent,
         COALESCE(SUM(CASE WHEN type = 'release' THEN amount ELSE 0 END), 0) as released
       FROM reservation_transactions
       WHERE reservation_id = ? AND voided_at IS NULL`,
      [reservationId]
    );
    const spent = totals?.spent ?? 0;
    const released = totals?.released ?? 0;

    // Reservations that already have spend/release activity need their history
    // reviewed first, so deleting them is blocked until that flow exists.
    if (spent > 0 || released > 0) {
      throw new Error('Reservations with activity must be reviewed before deleting');
    }

    const remaining = Math.max(0, reservation.amount - spent - released);

    if (remaining > 0) {
      if (destination === 'pool') {
        await addToPoolSnapshot(db, reservation.cycle_id, remaining);
      } else {
        // Unreviewed cycles subtract cycles.savings from the spendable pool, so
        // the reserved money has to move into that column as well.
        await db.runAsync(
          'UPDATE cycles SET savings = savings + ? WHERE id = ?',
          [remaining, reservation.cycle_id]
        );
        await recordSavingsMovement(db, {
          cycleId: reservation.cycle_id,
          type: 'contribution',
          amount: remaining,
          note: `Unused from ${reservation.name}`,
        });
      }
    }

    await db.runAsync(
      `UPDATE reservations
       SET deleted_at = datetime('now'),
           delete_destination = ?,
           delete_reason = COALESCE(delete_reason, '')
       WHERE id = ?`,
      [destination, reservationId]
    );

    await db.runAsync(
      `INSERT INTO reservation_deletions
         (cycle_id, reservation_id, name, original_amount, spent_amount, released_amount,
          remaining_moved, destination, was_mistake, archived, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '')`,
      [
        reservation.cycle_id,
        reservationId,
        reservation.name,
        reservation.amount,
        spent,
        released,
        remaining,
        destination,
      ]
    );

    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}
