import { useThemeColors } from '@/contexts/theme';
import { fromDateStr, toDateStr } from '@/lib/db';
import { DeleteConfirmModal } from '@/components/home/DeleteConfirmModal';
import { DeleteReservationModal } from '@/components/home/DeleteReservationModal';
import { MissedReviewState } from '@/components/home/MissedReviewState';
import { MoneySnapshot } from '@/components/home/MoneySnapshot';
import { NormalState } from '@/components/home/NormalState';
import { NewReservationModal } from '@/components/home/NewReservationModal';
import type {
  NewReservationFundingLine,
  NewReservationSourceOption,
} from '@/components/home/NewReservationModal';
import { ReservationModal } from '@/components/home/ReservationModal';
import { ReviewState } from '@/components/home/ReviewState';
import { SavingsModal } from '@/components/home/SavingsModal';
import {
  addSavingsWithdrawal,
  getSavingsBalance,
  getSavingsHistory,
  type SavingsLedgerRow,
} from '@/services/savingsService';
import { SpendModal } from '@/components/home/SpendModal';
import {
  getActiveCycle,
  getCycleTotalSpent,
  type ActiveCycleData,
  type ReservationRow,
} from '@/services/cycleService';
import {
  deleteReservation,
  undoReservationDeletion,
  type DeleteDestination,
  type ReservationDeleteMode,
} from '@/services/reservationDeleteService';
import { createFundedReservation } from '@/services/reservationCreateService';
import {
  addEntry,
  deleteEntry,
  getOrCreateTodayDay,
  getTodayEntries,
  updateEntry,
  type EntryRow,
} from '@/services/entryService';
import { scheduleReviewNotifications, scheduleSnoozeNotification } from '@/services/notificationService';
import {
  backfillMissingDays,
  confirmCatchUpReview,
  confirmReview,
  getMissedDays,
  getMissedEntries,
  type MissedDay,
} from '@/services/reviewService';
import {
  addReservationTransaction,
  deleteLastTransaction,
  getReservationTransactions,
  type ReservationTransactionRow,
} from '@/services/reservationService';
import { getOpenCyclePlan, type OpenCyclePlan } from '@/services/newCycleService';
import { getSettings } from '@/services/settingsService';
import { useFocusEffect } from '@react-navigation/native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorToast } from '@/components/ui/ErrorToast';
import { UndoToast } from '@/components/ui/UndoToast';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface HomeData {
  name: string;
  reviewTime: number;
  cycleData: ActiveCycleData;
  entries: EntryRow[];
  cycleTotalSpent: number;
  todayReviewed: boolean;
  missedDays: MissedDay[];
  missedEntries: EntryRow[];
  savingsBalance: number;
  savingsHistory: SavingsLedgerRow[];
  openPlan: OpenCyclePlan | null;
}

interface EditingEntry {
  id: number;
  note: string;
  amount: number;
}

type HomeStateType = 'normal' | 'waiting' | 'ended' | 'review' | 'post_review' | 'missed_review' | 'pending';

function formatTaka(amount: number): string {
  return `৳${Math.floor(Math.max(0, amount)).toLocaleString()}`;
}

function getHomeState(
  cycleData: ActiveCycleData,
  todayReviewed: boolean,
  isReviewMode: boolean,
  hasMissedDays: boolean,
  hasPendingPlan: boolean,
  devState?: string
): HomeStateType {
  if (devState === 'ended') return 'ended';
  if (devState === 'waiting') return 'waiting';
  if (devState === 'review') return 'review';
  if (devState === 'postReview') return 'post_review';
  if (hasPendingPlan) return 'pending';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = fromDateStr(cycleData.cycle.start_date); start.setHours(0, 0, 0, 0);
  const end = fromDateStr(cycleData.cycle.end_date); end.setHours(0, 0, 0, 0);
  if (start > today) return 'waiting';
  if (end < today) return 'ended';
  if (hasMissedDays) return 'missed_review';
  if (todayReviewed) return 'post_review';
  if (isReviewMode) return 'review';
  return 'normal';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const db = useSQLiteContext();
  const { devState } = useLocalSearchParams<{ devState?: string }>();
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);

  // Review
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [confirmingReview, setConfirmingReview] = useState(false);

  // Spend modal
  const [showModal, setShowModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EditingEntry | null>(null);
  const [modalNote, setModalNote] = useState('');
  const [modalAmount, setModalAmount] = useState('');
  const [modalSaving, setModalSaving] = useState(false);
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<EntryRow | null>(null);

  // Savings modal
  const [showSavingsModal, setShowSavingsModal] = useState(false);
  const [savingsStep, setSavingsStep] = useState<1 | 2>(1);
  const [savingsAmount, setSavingsAmount] = useState('');
  const [savingsNote, setSavingsNote] = useState('');
  const [savingsSaving, setSavingsSaving] = useState(false);

  // Reservation modal
  const [selectedReservation, setSelectedReservation] = useState<ReservationRow | null>(null);
  const [resTransactions, setResTransactions] = useState<ReservationTransactionRow[]>([]);
  const [resAmount, setResAmount] = useState('');
  const [resNote, setResNote] = useState('');
  const [resSaving, setResSaving] = useState(false);
  const [resConfirmingRelease, setResConfirmingRelease] = useState(false);
  const [showResDeleteConfirm, setShowResDeleteConfirm] = useState(false);
  const [resDeleteDestination, setResDeleteDestination] = useState<DeleteDestination>('pool');
  const [resDeleteHistoryAction, setResDeleteHistoryAction] = useState<'archive' | 'mistake'>('archive');
  const [resDeleteReason, setResDeleteReason] = useState('');

  // New reservation modal
  const [showNewReservation, setShowNewReservation] = useState(false);
  const [newResName, setNewResName] = useState('');
  const [newResAmount, setNewResAmount] = useState('');
  const [newResFundingLines, setNewResFundingLines] = useState<NewReservationFundingLine[]>([]);
  const [newResSaving, setNewResSaving] = useState(false);
  const [newResError, setNewResError] = useState<string | null>(null);

  // Catch-up
  const [catchUpNote, setCatchUpNote] = useState('');
  const [confirmingCatchUp, setConfirmingCatchUp] = useState(false);

  // Pay delayed
  const [isPayDelayed, setIsPayDelayed] = useState(false);

  // Review snooze
  const [reviewSnoozedUntil, setReviewSnoozedUntil] = useState<Date | null>(null);
  const reviewSnoozedUntilRef = useRef<Date | null>(null);

  // Error toast
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = useState(false);

  // Undo toast (reservation deletion)
  const [undoDeletionId, setUndoDeletionId] = useState<number | null>(null);
  const [undoToastMessage, setUndoToastMessage] = useState('');
  const [undoInProgress, setUndoInProgress] = useState(false);

  const load = useCallback(async () => {
    const [settings, cycleData, openPlan, savingsBalance, savingsHistory] = await Promise.all([
      getSettings(db),
      getActiveCycle(db),
      getOpenCyclePlan(db),
      getSavingsBalance(db),
      getSavingsHistory(db),
    ]);
    if (!settings || !cycleData) { setData(null); setLoading(false); return; }
    // Ensure every past calendar date in this cycle has a day row before
    // missed-day detection — otherwise dates with zero activity are invisible.
    await backfillMissingDays(
      db,
      cycleData.cycle.id,
      cycleData.cycle.start_date,
      cycleData.cycle.end_date,
      cycleData.dailyBudget
    );
    const [entries, cycleTotalSpent, todayDay, missedDays] = await Promise.all([
      getTodayEntries(db, cycleData.cycle.id),
      getCycleTotalSpent(db, cycleData.cycle.id),
      db.getFirstAsync<{ reviewed_at: string | null }>(
        'SELECT reviewed_at FROM days WHERE cycle_id = ? AND date = ?',
        [cycleData.cycle.id, toDateStr(new Date())]
      ),
      getMissedDays(db, cycleData.cycle.id, cycleData.cycle.end_date),
    ]);
    const missedEntries = await getMissedEntries(db, missedDays.map(d => d.id));
    const todayReviewed = !!(todayDay?.reviewed_at);
    const snooze = reviewSnoozedUntilRef.current;
    if (settings.notifications_enabled === 1 && (!snooze || new Date() >= snooze)) {
      scheduleReviewNotifications(settings.review_time).catch(() => {});
    }
    setData({ name: settings.name, reviewTime: settings.review_time, cycleData, entries, cycleTotalSpent, todayReviewed, missedDays, missedEntries, savingsBalance, savingsHistory, openPlan });
    setLoading(false);
  }, [db]);

  // Returning from the close/plan screens must refresh the home state.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state === 'active') load(); });
    const now = new Date();
    const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
    const timer = setTimeout(() => load(), midnight.getTime() - now.getTime() + 500);
    return () => { sub.remove(); clearTimeout(timer); };
  }, [load]);

  // ── Spend handlers ──────────────────────────────────────────────────────────
  function openAdd() {
    setEditingEntry(null); setModalNote(''); setModalAmount(''); setShowModal(true);
  }

  function openEdit(entry: EntryRow) {
    setEditingEntry({ id: entry.id, note: entry.note, amount: entry.amount });
    setModalNote(entry.note);
    setModalAmount(String(entry.amount));
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false); setEditingEntry(null); setModalNote(''); setModalAmount('');
  }

  function showError(msg: string) {
    setErrorMsg(msg);
  }

  async function handleSave() {
    if (!canSave || !data || modalSaving) return;
    setModalSaving(true);
    try {
      if (editingEntry) {
        await updateEntry(db, editingEntry.id, modalNote.trim(), parseFloat(modalAmount));
      } else {
        const dayId = await getOrCreateTodayDay(db, data.cycleData.cycle.id, data.cycleData.dailyBudget);
        await addEntry(db, dayId, modalNote.trim(), parseFloat(modalAmount));
      }
      closeModal();
      await load();
    } catch (e) {
      console.error('[spend save error]', e);
      showError('Failed to save entry. Please try again.');
    } finally {
      setModalSaving(false);
    }
  }

  async function handleDeleteEntry() {
    if (!confirmDeleteEntry || deletingEntry) return;
    setDeletingEntry(true);
    try {
      await deleteEntry(db, confirmDeleteEntry.id);
      setConfirmDeleteEntry(null);
      await load();
    } catch (e) {
      console.error('[spend delete error]', e);
      showError('Failed to delete entry. Please try again.');
    } finally {
      setDeletingEntry(false);
    }
  }

  // ── Snooze handler ──────────────────────────────────────────────────────────
  function handleSnoozeReview(minutes: number) {
    const until = new Date(Date.now() + minutes * 60 * 1000);
    reviewSnoozedUntilRef.current = until;
    setReviewSnoozedUntil(until);
    if (data) scheduleSnoozeNotification(until, data.reviewTime).catch(() => {});
  }

  // ── Review handlers ─────────────────────────────────────────────────────────
  async function handleConfirmReview() {
    if (!data || confirmingReview) return;
    setConfirmingReview(true);
    try {
      await confirmReview(db, data.cycleData.cycle.id, data.cycleData.dailyBudget, data.cycleData.leftInCycle, data.entries, reviewNote);
      setIsReviewMode(false);
      setReviewNote('');
      await load();
    } catch (e) {
      console.error('[confirm review error]', e);
      showError('Failed to confirm review. Please try again.');
    } finally {
      setConfirmingReview(false);
    }
  }

  async function handleConfirmCatchUp() {
    if (!data || confirmingCatchUp) return;
    const total = data.missedEntries.reduce((s, e) => s + e.amount, 0);
    setConfirmingCatchUp(true);
    try {
      await confirmCatchUpReview(db, data.missedDays, total, data.cycleData.leftInCycle, catchUpNote);
      setCatchUpNote('');
      await load();
    } catch (e) {
      console.error('[catch up review error]', e);
      showError('Failed to save catch-up review. Please try again.');
    } finally {
      setConfirmingCatchUp(false);
    }
  }

  // ── Reservation handlers ────────────────────────────────────────────────────
  function openNewReservation() {
    setNewResName('');
    setNewResAmount('');
    setNewResFundingLines([]);
    setNewResError(null);
    setShowNewReservation(true);
  }

  function closeNewReservation() {
    setShowNewReservation(false);
    setNewResName('');
    setNewResAmount('');
    setNewResFundingLines([]);
    setNewResError(null);
  }

  function addNewReservationSource(option: NewReservationSourceOption) {
    setNewResFundingLines((lines) => {
      if (lines.some((line) => line.key === option.key)) return lines;
      return [
        ...lines,
        {
          key: option.key,
          sourceType: option.sourceType,
          sourceReservationId: option.sourceReservationId,
          amount: '',
        },
      ];
    });
    setNewResError(null);
  }

  function changeNewReservationFundingAmount(key: string, value: string) {
    const sanitized = value.replace(/[^0-9.]/g, '');
    setNewResFundingLines((lines) =>
      lines.map((line) => (line.key === key ? { ...line, amount: sanitized } : line))
    );
    setNewResError(null);
  }

  function removeNewReservationSource(key: string) {
    setNewResFundingLines((lines) => lines.filter((line) => line.key !== key));
    setNewResError(null);
  }

  async function handleCreateNewReservation() {
    if (!data || newResSaving) return;
    setNewResSaving(true);
    setNewResError(null);
    try {
      await createFundedReservation(db, {
        cycleId: data.cycleData.cycle.id,
        name: newResName,
        amount: newResAmountNum,
        funding: newResFundingLines.map((line) => ({
          sourceType: line.sourceType,
          sourceReservationId: line.sourceReservationId,
          amount: parseFloat(line.amount) || 0,
        })),
      });
      closeNewReservation();
      await load();
    } catch (e) {
      setNewResError(e instanceof Error ? e.message : 'Failed to create the reservation. Please try again.');
    } finally {
      setNewResSaving(false);
    }
  }

  async function openReservation(r: ReservationRow) {
    setUndoDeletionId(null);
    setSelectedReservation(r);
    setResAmount(''); setResNote(''); setResConfirmingRelease(false);
    setResTransactions(await getReservationTransactions(db, r.id));
  }

  function closeReservation() {
    setSelectedReservation(null);
    setResTransactions([]);
    setResAmount(''); setResNote(''); setResConfirmingRelease(false);
    setShowResDeleteConfirm(false);
    setResDeleteDestination('pool');
    setResDeleteHistoryAction('archive');
    setResDeleteReason('');
  }

  async function refreshReservation(reservationId: number) {
    const [freshCycleData, transactions] = await Promise.all([
      getActiveCycle(db),
      getReservationTransactions(db, reservationId),
    ]);
    setSelectedReservation(freshCycleData?.reservations.find(r => r.id === reservationId) ?? null);
    setResTransactions(transactions);
  }

  async function handleResTransaction(type: 'spend' | 'release') {
    if (!selectedReservation || !resCanSubmit) return;
    setResSaving(true);
    try {
      await addReservationTransaction(db, selectedReservation.cycle_id, selectedReservation.id, type, resAmountNum, resNote);
      await Promise.all([load(), refreshReservation(selectedReservation.id)]);
      setResAmount(''); setResNote(''); setResConfirmingRelease(false);
    } catch (e) {
      console.error('[reservation transaction error]', e);
      showError('Failed to save. Please try again.');
    } finally {
      setResSaving(false);
    }
  }

  async function handleResUndoLast() {
    if (!selectedReservation || resTransactions.length === 0 || resSaving) return;
    setResSaving(true);
    try {
      await deleteLastTransaction(db, selectedReservation.cycle_id, selectedReservation.id);
      await Promise.all([load(), refreshReservation(selectedReservation.id)]);
    } catch (e) {
      console.error('[reservation undo error]', e);
      showError('Failed to undo. Please try again.');
    } finally {
      setResSaving(false);
    }
  }

  async function handleResDelete() {
    if (!selectedReservation || resSaving) return;
    const hasHistory = selectedReservation.spent > 0 || selectedReservation.released > 0;
    const mode: ReservationDeleteMode = hasHistory ? resDeleteHistoryAction : 'unused';
    setResSaving(true);
    try {
      const deletionId = await deleteReservation(db, selectedReservation.id, {
        destination: resDeleteDestination,
        mode,
        reason: hasHistory ? resDeleteReason.trim() : '',
      });
      await load();
      setShowResDeleteConfirm(false);
      closeReservation();
      if (deletionId !== null) {
        setUndoToastMessage(mode === 'archive' ? 'Reservation archived' : 'Reservation deleted');
        setUndoDeletionId(deletionId);
      } else {
        setUndoDeletionId(null);
      }
    } catch (e) {
      console.error('[reservation delete error]', e);
      showError('Failed to delete reservation.');
    } finally {
      setResSaving(false);
    }
  }

  async function handleUndoReservationDelete() {
    if (undoDeletionId === null || undoInProgress) return;
    setUndoInProgress(true);
    try {
      await undoReservationDeletion(db, undoDeletionId);
      setUndoDeletionId(null);
      setUndoToastMessage('');
      await load();
    } catch (e) {
      console.error('[reservation undo delete error]', e);
      showError(e instanceof Error ? e.message : 'Failed to undo the reservation deletion.');
    } finally {
      setUndoInProgress(false);
    }
  }

  // ── Savings handlers ────────────────────────────────────────────────────────
  function openSavings() {
    setSavingsStep(1);
    setSavingsAmount('');
    setSavingsNote('');
    setShowSavingsModal(true);
  }

  function closeSavings() {
    setShowSavingsModal(false);
    setSavingsStep(1);
    setSavingsAmount('');
    setSavingsNote('');
  }

  async function handleSavingsWithdraw() {
    if (!data || savingsSaving) return;
    const amount = parseFloat(savingsAmount);
    if (!amount || amount <= 0) return;
    setSavingsSaving(true);
    try {
      await addSavingsWithdrawal(db, data.cycleData.cycle.id, amount, savingsNote);
      await load();
      closeSavings();
    } catch (e) {
      console.error('[savings withdraw error]', e);
      showError(e instanceof Error ? e.message : 'Failed to record savings use. Please try again.');
    } finally {
      setSavingsSaving(false);
    }
  }

  // ── Loading / no data ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', fontSize: 14 }}>
          No active cycle found.
        </Text>
      </View>
    );
  }

  // ── Derived values ──────────────────────────────────────────────────────────
  const { cycleData, entries, todayReviewed, missedDays, missedEntries, cycleTotalSpent } = data;
  const navPillOffset = Math.max(insets.bottom, 16) + 76;
  const hasPendingPlan = data.openPlan?.status === 'pending_confirmation';
  const draftPlan = data.openPlan?.status === 'draft' ? data.openPlan : null;
  const homeState = getHomeState(cycleData, todayReviewed, isReviewMode, missedDays.length > 0, hasPendingPlan, devState);
  const snoozed = reviewSnoozedUntil !== null && new Date() < reviewSnoozedUntil;
  const reviewAvailable = new Date().getHours() >= data.reviewTime && !todayReviewed && homeState === 'normal' && !snoozed;

  const totalSpent = entries.reduce((s, e) => s + e.amount, 0);
  const remainingPool = cycleData.leftInCycle - totalSpent;
  const effectivePool = editingEntry ? cycleData.leftInCycle - totalSpent + editingEntry.amount : remainingPool;
  const modalAmountNum = parseFloat(modalAmount) || 0;
  const amountValid = modalAmountNum > 0;
  const poolExhausted = remainingPool <= 0 && !editingEntry;
  const hardCapError = amountValid && modalAmountNum > effectivePool
    ? `Exceeds remaining pool of ৳${Math.floor(effectivePool).toLocaleString()}`
    : null;
  const projectedDaily = !hardCapError && amountValid && cycleData.daysLeft > 0
    ? (effectivePool - modalAmountNum) / cycleData.daysLeft
    : null;
  const thresholdWarning = projectedDaily !== null && cycleData.cycle.budget_alert > 0 && projectedDaily < cycleData.cycle.budget_alert
    ? `Daily budget will drop to ৳${Math.floor(projectedDaily).toLocaleString()}, below your ৳${Math.floor(cycleData.cycle.budget_alert).toLocaleString()} alert`
    : null;
  const canSave = amountValid && !hardCapError && !poolExhausted;

  const resRemaining = selectedReservation
    ? selectedReservation.amount - selectedReservation.spent - selectedReservation.released
    : 0;
  const resAmountNum = parseFloat(resAmount) || 0;
  const resAmountValid = resAmountNum > 0;
  const resAmountError = resAmountValid && resAmountNum > resRemaining
    ? `Exceeds ৳${Math.floor(resRemaining).toLocaleString()} remaining`
    : null;
  const resCanSubmit = resAmountValid && !resAmountError && !resSaving;

  const savingsBalance = data.savingsBalance;
  const savingsAmountValid = (parseFloat(savingsAmount) || 0) > 0;
  const savingsAmountError = savingsAmountValid && (parseFloat(savingsAmount) || 0) > savingsBalance
    ? `Exceeds ৳${Math.floor(savingsBalance).toLocaleString()} available`
    : null;
  const savingsCanContinue = savingsAmountValid && !savingsAmountError;

  // New reservation (funded from the pool, savings, or other reservations)
  const availablePool = Math.max(0, remainingPool);
  const availableSavings = Math.max(
    0,
    Math.min(savingsBalance, cycleData.cycle.savings)
  );
  const newResSourceOptions: NewReservationSourceOption[] = [
    {
      key: 'pool',
      label: 'Budget pool',
      sourceType: 'pool',
      sourceReservationId: null,
      available: availablePool,
    },
    {
      key: 'savings',
      label: 'Savings',
      sourceType: 'savings',
      sourceReservationId: null,
      available: availableSavings,
    },
    ...cycleData.reservations
      .filter((r) => r.is_loan_linked !== 1)
      .map((r) => {
        const remaining = Math.max(0, r.amount - r.spent - r.released);
        return {
          key: `reservation:${r.id}`,
          label: r.name,
          sourceType: 'reservation' as const,
          sourceReservationId: r.id,
          available: remaining,
        };
      })
      .filter((option) => option.available > 0),
  ];
  const newResNameTrimmed = newResName.trim();
  const newResAmountNum = parseFloat(newResAmount) || 0;
  const newResAmountValid = Number.isFinite(newResAmountNum) && newResAmountNum > 0;
  const newResDuplicate = cycleData.reservations.some(
    r => r.name.trim().toLowerCase() === newResNameTrimmed.toLowerCase()
  );
  const newResParsedLines = newResFundingLines.map((line) => {
    const option = newResSourceOptions.find((o) => o.key === line.key);
    const parsed = parseFloat(line.amount);
    const lineAmount = Number.isFinite(parsed) ? parsed : 0;
    return {
      line,
      option,
      amount: lineAmount,
      isValid: lineAmount > 0 && option !== undefined && lineAmount <= option.available + 0.005,
    };
  });
  const newResAllLinesValid = newResParsedLines.every((entry) => entry.isValid);
  const newResFundedTotal = newResParsedLines.reduce(
    (sum, entry) => sum + (entry.isValid ? entry.amount : 0),
    0
  );
  const newResFundingMatches =
    newResAmountValid &&
    Math.abs(newResFundedTotal - newResAmountNum) <= 0.005;
  const newResOverAllocationEntry = newResParsedLines.find(
    (entry) => entry.option !== undefined && entry.amount > entry.option.available + 0.005
  );
  const newResFundingExceeds =
    newResAmountValid &&
    newResFundedTotal > newResAmountNum + 0.005;
  const newResErrorMessage = newResDuplicate
    ? 'A reservation with this name already exists'
    : newResOverAllocationEntry
      ? `${newResOverAllocationEntry.option?.label ?? 'That source'} only has ${formatTaka(newResOverAllocationEntry.option?.available ?? 0)} available`
      : newResFundingExceeds
        ? 'Funding exceeds the reservation amount'
        : null;
  const newResCanContinue =
    newResNameTrimmed.length > 0 &&
    newResNameTrimmed.length <= 40 &&
    newResAmountValid &&
    !newResDuplicate &&
    newResFundingLines.length > 0 &&
    newResAllLinesValid &&
    newResFundingMatches;
  const newResPoolTotal = newResParsedLines.reduce(
    (sum, entry) => sum + (entry.line.sourceType === 'pool' ? entry.amount : 0),
    0
  );
  const newResSavingsTotal = newResParsedLines.reduce(
    (sum, entry) => sum + (entry.line.sourceType === 'savings' ? entry.amount : 0),
    0
  );
  const newResProjectedDaily =
    cycleData.daysLeft > 0
      ? (cycleData.leftInCycle - newResPoolTotal) / cycleData.daysLeft
      : null;
  const newResProjectedSavings =
    newResSavingsTotal > 0 ? savingsBalance - newResSavingsTotal : null;

  // ── Inline state helpers ────────────────────────────────────────────────────
  function statRow(label: string, value: string, valueColor: string = colors.textPrimary) {
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11 }}>
        <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular' }}>{label}</Text>
        <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: valueColor }}>{value}</Text>
      </View>
    );
  }

  const cardShadow = {
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingHorizontal: 16,
    marginBottom: 12,
    shadowColor: '#000' as const,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  };

  // ── Single return ───────────────────────────────────────────────────────────
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>

      {/* Pay delayed */}
      {homeState === 'ended' && isPayDelayed && (
        <View style={{ flex: 1, paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
          <Text style={{ fontSize: 40, marginBottom: 16 }}>⏳</Text>
          <Text style={{ fontSize: 26, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, textAlign: 'center', letterSpacing: -0.5, marginBottom: 12 }}>
            Waiting for pay.
          </Text>
          <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center', lineHeight: 22, marginBottom: 40 }}>
            Come back when your pay arrives to start a new cycle.
          </Text>
          <Pressable
            onPress={() => router.push('/close-cycle')}
            style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 40, alignItems: 'center' }}
          >
            <Text style={{ color: '#fff', fontSize: 16, fontFamily: 'PlusJakartaSans_700Bold' }}>Pay arrived — close cycle</Text>
          </Pressable>
        </View>
      )}

      {/* Cycle ended */}
      {homeState === 'ended' && !isPayDelayed && (() => {
        const startFmt = fromDateStr(cycleData.cycle.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const endFmt = fromDateStr(cycleData.cycle.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const spendable = cycleData.pool - cycleData.cycle.savings - cycleData.reservationsTotal;
        const avgPerDay = cycleData.totalDays > 0 ? cycleTotalSpent / cycleData.totalDays : 0;
        const netAmount = spendable - cycleTotalSpent;
        const didSave = netAmount >= 0;
        const hasProtected = savingsBalance > 0 || cycleData.reservations.length > 0;
        return (
          <ScrollView contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 32), paddingHorizontal: 20 }} showsVerticalScrollIndicator={false}>
            <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6, marginLeft: 4 }}>
              {startFmt} – {endFmt}
            </Text>
            <Text style={{ fontSize: 34, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, letterSpacing: -1, marginBottom: 4, marginLeft: 4 }}>
              That&apos;s a wrap.
            </Text>
            <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 24, marginLeft: 4 }}>
              Your cycle has ended. Start a new one to continue.
            </Text>
            <View style={cardShadow}>
              {statRow('Total spent', `৳${Math.floor(cycleTotalSpent).toLocaleString()}`)}
              <View style={{ height: 1, backgroundColor: colors.border }} />
              {statRow('Daily average', `৳${Math.floor(avgPerDay).toLocaleString()}`)}
              <View style={{ height: 1, backgroundColor: colors.border }} />
              {statRow(didSave ? 'Underspent' : 'Overspent', `৳${Math.floor(Math.abs(netAmount)).toLocaleString()}`, didSave ? colors.primary : colors.error)}
            </View>
            {hasProtected && (
              <View style={cardShadow}>
                {savingsBalance > 0 && (
                  <>
                    {statRow('Savings', `৳${Math.floor(savingsBalance).toLocaleString()}`, colors.primary)}
                    {cycleData.reservations.length > 0 && <View style={{ height: 1, backgroundColor: colors.border }} />}
                  </>
                )}
                {cycleData.reservations.map((r, i) => (
                  <View key={r.id}>
                    {statRow(`${r.name} (reserved)`, `৳${Math.floor(r.amount - r.spent - r.released).toLocaleString()}`, colors.textSecondary)}
                    {i < cycleData.reservations.length - 1 && <View style={{ height: 1, backgroundColor: colors.border }} />}
                  </View>
                ))}
              </View>
            )}
            {cycleData.leftInCycle > 0 && (
              <View style={cardShadow}>
                {statRow('Left in pool', `৳${Math.floor(cycleData.leftInCycle).toLocaleString()}`)}
              </View>
            )}
            <Pressable
              onPress={() =>
                draftPlan
                  ? router.push({ pathname: '/new-cycle', params: { planId: String(draftPlan.id) } })
                  : router.push('/close-cycle')
              }
              style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 12 }}
            >
              <Text style={{ color: '#fff', fontSize: 16, fontFamily: 'PlusJakartaSans_700Bold' }}>
                {draftPlan ? 'Continue new cycle' : 'Close cycle'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => (draftPlan ? router.push('/close-cycle') : setIsPayDelayed(true))}
              style={{ borderRadius: 16, paddingVertical: 16, alignItems: 'center', borderWidth: 1.5, borderColor: colors.border }}
            >
              <Text style={{ color: colors.textSecondary, fontSize: 16, fontFamily: 'PlusJakartaSans_600SemiBold' }}>
                {draftPlan ? 'Change leftover choices' : 'Wait — pay was delayed'}
              </Text>
            </Pressable>
          </ScrollView>
        );
      })()}

      {/* Planned but waiting for its start date */}
      {homeState === 'pending' && data.openPlan && (() => {
        const pendingPlan = data.openPlan;
        const start = fromDateStr(pendingPlan.startDate); start.setHours(0, 0, 0, 0);
        const end = fromDateStr(pendingPlan.endDate);
        const now = new Date(); now.setHours(0, 0, 0, 0);
        const isDue = start <= now;
        const daysUntil = Math.round((start.getTime() - now.getTime()) / 86400000);
        const startFmt = start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        const endFmt = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        return (
          <View style={{ flex: 1, paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
            <Text style={{ fontSize: 40, marginBottom: 16 }}>{isDue ? '🚀' : '🗓️'}</Text>
            <Text style={{ fontSize: 26, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, textAlign: 'center', letterSpacing: -0.5, marginBottom: 12 }}>
              {isDue ? 'Ready when you are.' : 'Your cycle is planned.'}
            </Text>
            <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center', lineHeight: 22, marginBottom: 8 }}>
              {isDue
                ? 'Confirm your plan to start the daily cycle.'
                : `It starts ${startFmt}. Open the app then to confirm.`}
            </Text>
            <Text style={{ fontSize: 13, color: colors.primary, fontFamily: 'PlusJakartaSans_600SemiBold', textAlign: 'center', marginBottom: 8 }}>
              {startFmt} – {endFmt}
            </Text>
            {!isDue && (
              <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center', marginBottom: 8 }}>
                {daysUntil} {daysUntil === 1 ? 'day' : 'days'} to go
              </Text>
            )}
            <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center', marginBottom: 32 }}>
              Carried in: ৳{Math.floor(pendingPlan.carryPool).toLocaleString()} pool · ৳{Math.floor(pendingPlan.carrySavings).toLocaleString()} savings
            </Text>
            <Pressable
              onPress={() => router.push({ pathname: '/new-cycle', params: { planId: String(pendingPlan.id) } })}
              style={{ backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 40, alignItems: 'center' }}
            >
              <Text style={{ color: '#fff', fontSize: 16, fontFamily: 'PlusJakartaSans_700Bold' }}>
                {isDue ? 'Confirm & start cycle' : 'Review plan'}
              </Text>
            </Pressable>
          </View>
        );
      })()}

      {/* Waiting */}
      {homeState === 'waiting' && (() => {
        const startFmt = fromDateStr(cycleData.cycle.start_date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
        const today2 = new Date(); today2.setHours(0, 0, 0, 0);
        const start2 = fromDateStr(cycleData.cycle.start_date); start2.setHours(0, 0, 0, 0);
        const daysUntil = Math.round((start2.getTime() - today2.getTime()) / 86400000);
        return (
          <View style={{ flex: 1, paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
            <Text style={{ fontSize: 40, marginBottom: 16 }}>⏳</Text>
            <Text style={{ fontSize: 26, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, textAlign: 'center', letterSpacing: -0.5, marginBottom: 12 }}>
              Waiting patiently.
            </Text>
            <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center', lineHeight: 22, marginBottom: 8 }}>
              Unlike your friends that leave when you&apos;re broke, we&apos;re still here.
            </Text>
            <Text style={{ fontSize: 13, color: colors.primary, fontFamily: 'PlusJakartaSans_600SemiBold', textAlign: 'center', marginBottom: 40 }}>
              Cycle starts {startFmt} · {daysUntil} {daysUntil === 1 ? 'day' : 'days'} away
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center' }}>
              Nothing to do until then — we&apos;ll be here.
            </Text>
          </View>
        );
      })()}

      {/* Missed review */}
      {homeState === 'missed_review' && (
        <MissedReviewState
          cycleData={cycleData}
          savingsBalance={data.savingsBalance}
          missedDays={missedDays}
          missedEntries={missedEntries}
          navPillOffset={navPillOffset}
          insets={insets}
          note={catchUpNote}
          onChangeNote={setCatchUpNote}
          confirming={confirmingCatchUp}
          onConfirm={handleConfirmCatchUp}
          onReload={load}
          onError={showError}
        />
      )}

      {/* Review */}
      {homeState === 'review' && (
        <ReviewState
          cycleData={cycleData}
          savingsBalance={data.savingsBalance}
          entries={entries}
          navPillOffset={navPillOffset}
          insets={insets}
          reviewNote={reviewNote}
          onChangeNote={setReviewNote}
          confirming={confirmingReview}
          onConfirm={handleConfirmReview}
          onOpenAdd={openAdd}
          onOpenEdit={openEdit}
          onDeleteEntry={setConfirmDeleteEntry}
        />
      )}

      {/* Post-review */}
      {homeState === 'post_review' && (() => {
        const todayTotalSpent = entries.reduce((s, e) => s + e.amount, 0);
        const todaySaved = Math.max(0, cycleData.dailyBudget - todayTotalSpent);
        const now = new Date();
        const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
        const msLeft = midnight.getTime() - now.getTime();
        const hoursLeft = Math.floor(msLeft / 3600000);
        const minsLeft = Math.floor((msLeft % 3600000) / 60000);
        const countdown = hoursLeft > 0 ? `${hoursLeft}h ${minsLeft}m until tomorrow` : `${minsLeft}m until tomorrow`;
        return (
          <View style={{ flex: 1, paddingTop: insets.top }}>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 40, paddingBottom: Math.max(insets.bottom, 32) }} showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 36, marginBottom: 16 }}>✅</Text>
              <Text style={{ fontSize: 30, fontFamily: 'PlusJakartaSans_800ExtraBold', color: colors.textPrimary, letterSpacing: -0.5, marginBottom: 8 }}>
                You&apos;re done for today.
              </Text>
              <Text style={{ fontSize: 15, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 32 }}>
                See you tomorrow.
              </Text>
              <View style={{ marginBottom: 16 }}>
                <MoneySnapshot
                  poolLeft={Math.max(0, cycleData.leftInCycle)}
                  savingsBalance={savingsBalance}
                  reservations={cycleData.reservations}
                />
              </View>
              <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, marginBottom: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13 }}>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular' }}>Spent today</Text>
                  <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }}>৳{Math.floor(todayTotalSpent).toLocaleString()}</Text>
                </View>
                {todaySaved > 0 && (
                  <>
                    <View style={{ height: 1, backgroundColor: colors.border }} />
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13 }}>
                      <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular' }}>Saved today</Text>
                      <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.primary }}>৳{Math.floor(todaySaved).toLocaleString()}</Text>
                    </View>
                  </>
                )}
              </View>
              <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', textAlign: 'center' }}>{countdown}</Text>
            </ScrollView>
          </View>
        );
      })()}

      {/* Normal */}
      {homeState === 'normal' && (
        <NormalState
          cycleData={cycleData}
          entries={entries}
          cycleTotalSpent={cycleTotalSpent}
          navPillOffset={navPillOffset}
          insets={insets}
          reviewAvailable={reviewAvailable}
          onStartReview={() => setIsReviewMode(true)}
          onSnoozeReview={handleSnoozeReview}
          onOpenAdd={openAdd}
          onOpenEdit={openEdit}
          onDeleteEntry={setConfirmDeleteEntry}
          onSelectReservation={openReservation}
          savingsBalance={savingsBalance}
          onPressSavings={openSavings}
          onNewReservation={openNewReservation}
        />
      )}

      {/* Shared modals — rendered once, used by normal + review states */}
      <SpendModal
        visible={showModal}
        onClose={closeModal}
        editingEntry={editingEntry}
        note={modalNote}
        onChangeNote={setModalNote}
        amount={modalAmount}
        onChangeAmount={v => setModalAmount(v.replace(/[^0-9.]/g, ''))}
        saving={modalSaving}
        onSave={handleSave}
        canSave={canSave}
        poolExhausted={poolExhausted}
        hardCapError={hardCapError}
        thresholdWarning={thresholdWarning}
      />

      <DeleteConfirmModal
        entry={confirmDeleteEntry}
        onConfirm={handleDeleteEntry}
        onCancel={() => setConfirmDeleteEntry(null)}
        deleting={deletingEntry}
      />

      <ReservationModal
        reservation={selectedReservation}
        transactions={resTransactions}
        onClose={closeReservation}
        amount={resAmount}
        onChangeAmount={v => setResAmount(v.replace(/[^0-9.]/g, ''))}
        note={resNote}
        onChangeNote={setResNote}
        amountError={resAmountError}
        canSubmit={resCanSubmit}
        saving={resSaving}
        confirmingRelease={resConfirmingRelease}
        onSpend={() => handleResTransaction('spend')}
        onReleasePress={() => setResConfirmingRelease(true)}
        onConfirmRelease={() => handleResTransaction('release')}
        onCancelRelease={() => setResConfirmingRelease(false)}
        onUseFullAmount={() => setResAmount(String(resRemaining))}
        onUndoLast={handleResUndoLast}
        onDeleteReservation={() => {
          setUndoDeletionId(null);
          setResDeleteDestination('pool');
          setResDeleteHistoryAction('archive');
          setResDeleteReason('');
          setShowResDeleteConfirm(true);
        }}
      />

      <DeleteReservationModal
        visible={showResDeleteConfirm}
        reservation={selectedReservation}
        transactions={resTransactions}
        historyAction={resDeleteHistoryAction}
        onChangeHistoryAction={setResDeleteHistoryAction}
        reason={resDeleteReason}
        onChangeReason={setResDeleteReason}
        destination={resDeleteDestination}
        onChangeDestination={setResDeleteDestination}
        onConfirm={handleResDelete}
        onCancel={() => setShowResDeleteConfirm(false)}
        deleting={resSaving}
      />
      <SavingsModal
        visible={showSavingsModal}
        onClose={closeSavings}
        savingsBalance={savingsBalance}
        history={data.savingsHistory}
        step={savingsStep}
        amount={savingsAmount}
        note={savingsNote}
        onChangeAmount={setSavingsAmount}
        onChangeNote={setSavingsNote}
        amountError={savingsAmountError}
        canContinue={savingsCanContinue}
        saving={savingsSaving}
        onContinue={() => setSavingsStep(2)}
        onBack={() => setSavingsStep(1)}
        onConfirm={handleSavingsWithdraw}
      />
      <NewReservationModal
        visible={showNewReservation}
        name={newResName}
        onChangeName={v => { setNewResName(v); setNewResError(null); }}
        amount={newResAmount}
        onChangeAmount={v => { setNewResAmount(v.replace(/[^0-9.]/g, '')); setNewResError(null); }}
        sourceOptions={newResSourceOptions}
        fundingLines={newResFundingLines}
        onAddSource={addNewReservationSource}
        onChangeFundingAmount={changeNewReservationFundingAmount}
        onRemoveSource={removeNewReservationSource}
        fundedTotal={newResFundedTotal}
        projectedDaily={newResProjectedDaily}
        projectedSavings={newResProjectedSavings}
        budgetAlert={cycleData.cycle.budget_alert}
        canContinue={newResCanContinue}
        saving={newResSaving}
        error={newResError ?? newResErrorMessage}
        onClose={closeNewReservation}
        onContinue={() => setNewResError(null)}
        onConfirm={handleCreateNewReservation}
      />

      <UndoToast
        deletionId={undoDeletionId}
        message={undoToastMessage}
        onUndo={handleUndoReservationDelete}
        onDismiss={() => setUndoDeletionId(null)}
        undoing={undoInProgress}
        bottomOffset={errorMsg ? navPillOffset + 72 : navPillOffset + 16}
      />
      <ErrorToast
        message={errorMsg}
        onDismiss={() => setErrorMsg(null)}
        bottomOffset={navPillOffset + 16}
      />
    </View>
  );
}
