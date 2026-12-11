import { useThemeColors } from '@/contexts/theme';
import type { ReservationRow } from '@/services/cycleService';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';

interface Props {
  visible: boolean;
  reservation: ReservationRow | null;
  destination: 'pool' | 'savings';
  onChangeDestination: (d: 'pool' | 'savings') => void;
  onConfirm: () => void;
  onCancel: () => void;
  deleting?: boolean;
}

export function DeleteReservationModal({
  visible,
  reservation,
  destination,
  onChangeDestination,
  onConfirm,
  onCancel,
  deleting = false,
}: Props) {
  const colors = useThemeColors();
  if (!visible || !reservation) return null;

  const remaining = Math.max(0, reservation.amount - reservation.spent - reservation.released);
  const hasRemaining = remaining > 0;
  const hasHistory = reservation.spent > 0 || reservation.released > 0;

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

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
        onPress={onCancel}
      >
        <Pressable onPress={() => {}} style={{ width: '100%' }}>
          <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20 }}>
            <Text style={{ fontSize: 17, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary, marginBottom: 8 }}>
              Delete &quot;{reservation.name}&quot;?
            </Text>
            {hasHistory ? (
              <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 20 }}>
                This reservation has activity. Review its history before deleting.
              </Text>
            ) : hasRemaining ? (
              <>
                <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 20 }}>
                  ৳{Math.floor(remaining).toLocaleString()} of this reservation is still unused. Where should it go?
                </Text>
                <View style={{ marginBottom: 14 }}>
                  {renderOption('pool', 'Back to budget', 'Adds to what you can spend')}
                  {renderOption('savings', 'Move to savings', 'Saved for later')}
                </View>
              </>
            ) : (
              <Text style={{ fontSize: 14, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_400Regular', marginBottom: 20 }}>
                There is no unused money to move.
              </Text>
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
                disabled={deleting || hasHistory}
                style={{ flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 14, backgroundColor: colors.error, opacity: hasHistory ? 0.4 : 1 }}
              >
                {deleting
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={{ fontSize: 15, color: '#fff', fontFamily: 'PlusJakartaSans_600SemiBold' }}>Delete</Text>
                }
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
