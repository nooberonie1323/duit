import { useThemeColors } from '@/contexts/theme';
import type { ReservationRow } from '@/services/cycleService';
import type { ReservationTransactionRow } from '@/services/reservationService';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

interface Props {
  visible: boolean;
  reservation: ReservationRow | null;
  transactions: ReservationTransactionRow[];
  historyAction: 'archive' | 'mistake';
  onChangeHistoryAction: (action: 'archive' | 'mistake') => void;
  reason: string;
  onChangeReason: (reason: string) => void;
  destination: 'pool' | 'savings';
  onChangeDestination: (d: 'pool' | 'savings') => void;
  onConfirm: () => void;
  onCancel: () => void;
  deleting?: boolean;
}

const REASON_MAX_LENGTH = 120;

export function DeleteReservationModal({
  visible,
  reservation,
  transactions,
  historyAction,
  onChangeHistoryAction,
  reason,
  onChangeReason,
  destination,
  onChangeDestination,
  onConfirm,
  onCancel,
  deleting = false,
}: Props) {
  const colors = useThemeColors();
  if (!visible || !reservation) return null;

  const hasHistory = reservation.spent > 0 || reservation.released > 0;
  const amountToMove = hasHistory
    ? historyAction === 'archive'
      ? Math.max(0, reservation.amount - reservation.spent - reservation.released)
      : Math.max(0, reservation.amount - reservation.released)
    : Math.max(0, reservation.amount - reservation.spent - reservation.released);
  const hasMoneyToMove = amountToMove > 0;
  const isReasonMissing = hasHistory && reason.trim().length === 0;
  const confirmLabel = hasHistory && historyAction === 'archive' ? 'Archive' : 'Delete';

  function renderOption(value: 'pool' | 'savings', label: string, subtitle: string) {
    const selected = destination === value;
    return (
      <Pressable
        onPress={() => onChangeDestination(value)}
        disabled={deleting}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: 14,
          borderWidth: 1.5,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primaryLight : colors.card,
          marginBottom: 10,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }}>
            {label}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginTop: 2 }}>
            {subtitle}
          </Text>
        </View>
        {selected && (
          <Text style={{ fontSize: 16, color: colors.primary, fontFamily: 'PlusJakartaSans_700Bold' }}>✓</Text>
        )}
      </Pressable>
    );
  }

  function renderHistoryAction(value: 'archive' | 'mistake', label: string, subtitle: string) {
    const selected = historyAction === value;
    return (
      <Pressable
        onPress={() => onChangeHistoryAction(value)}
        disabled={deleting}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: 14,
          borderWidth: 1.5,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primaryLight : colors.card,
          marginBottom: 10,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }}>
            {label}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginTop: 2 }}>
            {subtitle}
          </Text>
        </View>
        {selected && (
          <Text style={{ fontSize: 16, color: colors.primary, fontFamily: 'PlusJakartaSans_700Bold' }}>✓</Text>
        )}
      </Pressable>
    );
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
        onPress={onCancel}
      >
        <Pressable onPress={() => {}} style={{ width: '100%', maxHeight: '85%' }}>
          <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20, maxHeight: '85%' }}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 17, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary, marginBottom: 8 }}>
                {hasHistory ? `Review "${reservation.name}"` : `Delete "${reservation.name}"?`}
              </Text>

              {hasHistory ? (
                <>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 14 }}>
                    This reservation has activity. Review its history before deciding what to do.
                  </Text>

                  <View style={{ maxHeight: 140, marginBottom: 16 }}>
                    <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>
                      {transactions.map((transaction, index) => (
                        <View
                          key={transaction.id}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingVertical: 8,
                            borderTopWidth: index === 0 ? 0 : 1,
                            borderTopColor: colors.border,
                          }}
                        >
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textPrimary }}>
                              {transaction.type === 'spend' ? 'Spent' : 'Sent to pool'}
                            </Text>
                            {transaction.note ? (
                              <Text style={{ fontSize: 12, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginTop: 1 }}>
                                {transaction.note}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                            ৳{Math.floor(transaction.amount).toLocaleString()}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  </View>

                  <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary, marginBottom: 10 }}>
                    Were the spends real or mistakes?
                  </Text>
                  {renderHistoryAction('archive', 'They were real', 'Archive it and keep the spending history')}
                  {renderHistoryAction('mistake', 'They were mistakes', 'Void the spends and restore the money')}
                </>
              ) : null}

              {hasMoneyToMove ? (
                <View style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 14 }}>
                    {hasHistory
                      ? `৳${Math.floor(amountToMove).toLocaleString()} will move to your destination.`
                      : `৳${Math.floor(amountToMove).toLocaleString()} of this reservation is still unused. Where should it go?`}
                  </Text>
                  {renderOption('pool', 'Back to budget', 'Adds to what you can spend')}
                  {renderOption('savings', 'Move to savings', 'Saved for later')}
                </View>
              ) : (
                <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 20 }}>
                  {hasHistory ? 'There is no money to move.' : 'There is no unused money to move.'}
                </Text>
              )}

              {hasHistory && (
                <View style={{ marginBottom: 18 }}>
                  <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>
                    Reason (required)
                  </Text>
                  <View style={{ backgroundColor: colors.background, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12 }}>
                    <TextInput
                      value={reason}
                      onChangeText={onChangeReason}
                      placeholder="e.g. booked a trip"
                      placeholderTextColor={colors.textSecondary}
                      style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textPrimary }}
                      maxLength={REASON_MAX_LENGTH}
                      multiline
                    />
                  </View>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={onCancel}
                  disabled={deleting}
                  style={{ flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 14, borderWidth: 1.5, borderColor: colors.border }}
                >
                  <Text style={{ fontSize: 15, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_600SemiBold' }}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={onConfirm}
                  disabled={deleting || isReasonMissing}
                  style={{
                    flex: 1,
                    paddingVertical: 14,
                    alignItems: 'center',
                    borderRadius: 14,
                    backgroundColor: confirmLabel === 'Archive' ? colors.primary : colors.error,
                    opacity: deleting || isReasonMissing ? 0.4 : 1,
                  }}
                >
                  {deleting
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={{ fontSize: 15, color: '#fff', fontFamily: 'PlusJakartaSans_600SemiBold' }}>{confirmLabel}</Text>
                  }
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
