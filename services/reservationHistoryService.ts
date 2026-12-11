import type { SQLiteDatabase } from 'expo-sqlite';
import {
  getReservationTransactions,
  type ReservationTransactionRow,
} from '@/services/reservationService';

export interface ArchivedReservationHistory {
  id: number;
  cycle_id: number;
  name: string;
  amount: number;
  spent: number;
  released: number;
  archived_at: string;
  delete_reason: string | null;
  delete_destination: string | null;
  transactions: ReservationTransactionRow[];
}

export interface ReservationDeletionHistory {
  id: number;
  cycle_id: number;
  reservation_id: number;
  name: string;
  original_amount: number;
  spent_amount: number;
  released_amount: number;
  remaining_moved: number;
  destination: string;
  was_mistake: number;
  reason: string;
  created_at: string;
}

export interface ReservationsHistoryData {
  archived: ArchivedReservationHistory[];
  deletions: ReservationDeletionHistory[];
}

interface ArchivedReservationRow {
  id: number;
  cycle_id: number;
  name: string;
  amount: number;
  spent: number;
  released: number;
  archived_at: string;
  delete_reason: string | null;
  delete_destination: string | null;
}

// Read-only history of archived reservations across every cycle. Only real
// (non-voided) transactions count towards the spent and released totals.
export async function getReservationsHistory(db: SQLiteDatabase): Promise<ReservationsHistoryData> {
  const archivedRows = await db.getAllAsync<ArchivedReservationRow>(
    `SELECT r.id, r.cycle_id, r.name, r.amount, r.archived_at, r.delete_reason, r.delete_destination,
            COALESCE(SUM(CASE WHEN rt.type = 'spend' THEN rt.amount ELSE 0 END), 0) as spent,
            COALESCE(SUM(CASE WHEN rt.type = 'release' THEN rt.amount ELSE 0 END), 0) as released
     FROM reservations r
     LEFT JOIN reservation_transactions rt ON rt.reservation_id = r.id AND rt.voided_at IS NULL
     WHERE r.archived_at IS NOT NULL
     GROUP BY r.id
     ORDER BY r.archived_at DESC, r.id DESC`
  );

  const archived: ArchivedReservationHistory[] = [];
  for (const row of archivedRows) {
    const transactions = await getReservationTransactions(db, row.id);
    archived.push({ ...row, transactions });
  }

  const deletions = await db.getAllAsync<ReservationDeletionHistory>(
    `SELECT id, cycle_id, reservation_id, name, original_amount, spent_amount, released_amount,
            remaining_moved, destination, was_mistake, reason, created_at
     FROM reservation_deletions
     WHERE archived = 0
     ORDER BY created_at DESC, id DESC`
  );

  return { archived, deletions };
}
