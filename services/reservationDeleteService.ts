import type { SQLiteDatabase } from 'expo-sqlite';
import { addToPoolSnapshot } from '@/services/poolSnapshotService';
import { recordSavingsMovement } from '@/services/savingsService';

export type DeleteDestination = 'pool' | 'savings';
export type ReservationDeleteMode = 'unused' | 'archive' | 'mistake';

export interface DeleteReservationOptions {
  destination: DeleteDestination;
  mode: ReservationDeleteMode;
  reason?: string;
}

export const RESERVATION_DELETE_RELEASE_NOTE = 'Moved during reservation deletion';

interface ReservationForDelete {
  cycle_id: number;
  name: string;
  amount: number;
  deleted_at: string | null;
  archived_at: string | null;
  is_loan_linked: number;
}

// Moves money that is no longer reserved to the chosen destination. Callers
// already own the database transaction, so this must not open its own.
async function moveToDestination(
  db: SQLiteDatabase,
  reservation: ReservationForDelete,
  destination: DeleteDestination,
  amount: number
): Promise<void> {
  if (amount <= 0) return;

  if (destination === 'pool') {
    await addToPoolSnapshot(db, reservation.cycle_id, amount);
    return;
  }

  // Unreviewed cycles subtract cycles.savings from the spendable pool, so the
  // reserved money has to move into that column as well.
  await db.runAsync(
    'UPDATE cycles SET savings = savings + ? WHERE id = ?',
    [amount, reservation.cycle_id]
  );
  await recordSavingsMovement(db, {
    cycleId: reservation.cycle_id,
    type: 'contribution',
    amount,
    note: `${RESERVATION_DELETE_RELEASE_NOTE}: ${reservation.name}`,
  });
}

// Deletes an unused reservation, or reviews a reservation that already has
// activity: real spending archives it, mistaken spending voids the spend rows
// and restores the money. Every run writes one audit row and never removes
// historical transactions.
export async function deleteReservation(
  db: SQLiteDatabase,
  reservationId: number,
  options: DeleteReservationOptions
): Promise<void> {
  await db.execAsync('BEGIN');
  try {
    const reservation = await db.getFirstAsync<ReservationForDelete>(
      `SELECT r.cycle_id, r.name, r.amount, r.deleted_at, r.archived_at,
              CASE WHEN EXISTS (
                SELECT 1 FROM loan_repayment_records lrr WHERE lrr.reservation_id = r.id
              ) THEN 1 ELSE 0 END as is_loan_linked
       FROM reservations r
       WHERE r.id = ?`,
      [reservationId]
    );
    if (!reservation || reservation.deleted_at !== null || reservation.archived_at !== null) {
      await db.execAsync('COMMIT');
      return;
    }
    if (reservation.is_loan_linked === 1) {
      throw new Error('Loan-payment reservations cannot be deleted');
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
    const hasHistory = spent > 0 || released > 0;
    const reason = options.reason?.trim() ?? '';

    if (options.mode === 'unused') {
      if (hasHistory) {
        throw new Error('Reservations with activity must be reviewed before deleting');
      }
    } else {
      if (!hasHistory) {
        throw new Error('This reservation has no activity to review');
      }
      if (!reason) {
        throw new Error('A reason is required when reviewing this reservation');
      }
    }

    let amountToMove = 0;
    let wasMistake = 0;
    let archived = 0;
    let auditReason = '';

    if (options.mode === 'unused') {
      amountToMove = Math.max(0, reservation.amount - spent - released);
      await moveToDestination(db, reservation, options.destination, amountToMove);
      await db.runAsync(
        `UPDATE reservations
         SET deleted_at = datetime('now'),
             delete_destination = ?,
             delete_reason = '',
             delete_was_mistake = 0
         WHERE id = ?`,
        [options.destination, reservationId]
      );
    } else if (options.mode === 'archive') {
      amountToMove = Math.max(0, reservation.amount - spent - released);
      if (amountToMove > 0) {
        // The leftover is released so the archived reservation keeps no
        // remaining money while its real spending history stays intact.
        await db.runAsync(
          `INSERT INTO reservation_transactions (reservation_id, type, amount, note)
           VALUES (?, 'release', ?, ?)`,
          [reservationId, amountToMove, RESERVATION_DELETE_RELEASE_NOTE]
        );
      }
      await moveToDestination(db, reservation, options.destination, amountToMove);
      await db.runAsync(
        `UPDATE reservations
         SET archived_at = datetime('now'),
             deleted_at = NULL,
             delete_destination = ?,
             delete_reason = ?,
             delete_was_mistake = 0
         WHERE id = ?`,
        [options.destination, reason, reservationId]
      );
      archived = 1;
      auditReason = reason;
    } else {
      // Mistake: the spend rows are voided so the money is restored.
      await db.runAsync(
        `UPDATE reservation_transactions
         SET voided_at = datetime('now')
         WHERE reservation_id = ? AND type = 'spend' AND voided_at IS NULL`,
        [reservationId]
      );
      amountToMove = Math.max(0, reservation.amount - released);
      if (amountToMove > 0) {
        await db.runAsync(
          `INSERT INTO reservation_transactions (reservation_id, type, amount, note)
           VALUES (?, 'release', ?, ?)`,
          [reservationId, amountToMove, RESERVATION_DELETE_RELEASE_NOTE]
        );
      }
      await moveToDestination(db, reservation, options.destination, amountToMove);
      await db.runAsync(
        `UPDATE reservations
         SET deleted_at = datetime('now'),
             delete_destination = ?,
             delete_reason = ?,
             delete_was_mistake = 1
         WHERE id = ?`,
        [options.destination, reason, reservationId]
      );
      wasMistake = 1;
      auditReason = reason;
    }

    await db.runAsync(
      `INSERT INTO reservation_deletions
         (cycle_id, reservation_id, name, original_amount, spent_amount, released_amount,
          remaining_moved, destination, was_mistake, archived, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reservation.cycle_id,
        reservationId,
        reservation.name,
        reservation.amount,
        spent,
        released,
        amountToMove,
        options.destination,
        wasMistake,
        archived,
        auditReason,
      ]
    );

    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }
}
