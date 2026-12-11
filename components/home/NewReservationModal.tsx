import { useThemeColors } from '@/contexts/theme';
import { ActivityIndicator, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useEffect, useState } from 'react';

const NAME_MAX_LENGTH = 40;

interface Props {
  visible: boolean;
  name: string;
  onChangeName: (value: string) => void;
  amount: string;
  onChangeAmount: (value: string) => void;
  availablePool: number;
  availableSavings: number;
  sourceType: 'pool' | 'savings';
  onChangeSourceType: (source: 'pool' | 'savings') => void;
  projectedDaily: number | null;
  projectedSavings: number | null;
  budgetAlert: number;
  canContinue: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onContinue: () => void;
  onConfirm: () => void;
}

function formatTaka(amount: number): string {
  return `৳${Math.floor(Math.max(0, amount)).toLocaleString()}`;
}

export function NewReservationModal({
  visible,
  name,
  onChangeName,
  amount,
  onChangeAmount,
  availablePool,
  availableSavings,
  sourceType,
  onChangeSourceType,
  projectedDaily,
  projectedSavings,
  budgetAlert,
  canContinue,
  saving,
  error,
  onClose,
  onContinue,
  onConfirm,
}: Props) {
  const colors = useThemeColors();
  const [step, setStep] = useState<1 | 2>(1);

  // Every fresh open starts on the details step.
  useEffect(() => {
    if (visible) setStep(1);
  }, [visible]);

  const amountNum = parseFloat(amount) || 0;
  const isBelowAlert =
    sourceType === 'pool' &&
    budgetAlert > 0 &&
    projectedDaily !== null &&
    projectedDaily < budgetAlert;
  const sourceLabel = sourceType === 'pool' ? 'Budget pool' : 'Savings';

  function sourceRow(
    label: string,
    detail: string,
    value: 'pool' | 'savings'
  ) {
    const isSelected = sourceType === value;
    return (
      <Pressable
        onPress={() => onChangeSourceType(value)}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: colors.background,
          borderRadius: 12,
          borderWidth: 1.5,
          borderColor: isSelected ? colors.primary : colors.border,
          paddingHorizontal: 14,
          paddingVertical: 12,
          marginBottom: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              borderWidth: 1.5,
              borderColor: isSelected ? colors.primary : colors.border,
              backgroundColor: isSelected ? colors.primary : 'transparent',
              marginRight: 10,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSelected && (
              <Text style={{ fontSize: 11, color: '#fff', fontFamily: 'PlusJakartaSans_700Bold', lineHeight: 14 }}>
                ✓
              </Text>
            )}
          </View>
          <Text
            style={{
              fontSize: 15,
              fontFamily: isSelected ? 'PlusJakartaSans_600SemiBold' : 'PlusJakartaSans_400Regular',
              color: isSelected ? colors.textPrimary : colors.textSecondary,
            }}
          >
            {label}
          </Text>
        </View>
        <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }}>
          {detail}
        </Text>
      </Pressable>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
        onPress={onClose}
      >
        <Pressable onPress={() => {}} style={{ width: '100%' }}>
          <View style={{ backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                  {step === 1 ? 'New reservation' : 'Confirm reservation'}
                </Text>
                {step === 1 && (
                  <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, marginTop: 2 }}>
                    {sourceType === 'pool'
                      ? `Available from budget: ${formatTaka(availablePool)}`
                      : `Available from savings: ${formatTaka(availableSavings)}`}
                  </Text>
                )}
              </View>
              <Pressable onPress={onClose} hitSlop={8}>
                <Text style={{ fontSize: 22, color: colors.textSecondary, lineHeight: 24, includeFontPadding: false }}>×</Text>
              </Pressable>
            </View>

            {step === 1 ? (
              <View>
                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>
                  Name
                </Text>
                <View style={{ backgroundColor: colors.background, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 14 }}>
                  <TextInput
                    value={name}
                    onChangeText={onChangeName}
                    placeholder="What is this reservation for?"
                    placeholderTextColor={colors.textSecondary}
                    style={{ fontSize: 15, color: colors.textPrimary, fontFamily: 'PlusJakartaSans_400Regular' }}
                    maxLength={NAME_MAX_LENGTH}
                    returnKeyType="next"
                  />
                </View>

                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>
                  Amount
                </Text>
                <View style={{
                  backgroundColor: colors.background, borderRadius: 12, borderWidth: 1.5,
                  borderColor: amountNum > 0 ? colors.primary : colors.border,
                  paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center',
                  marginBottom: error ? 8 : 14,
                }}>
                  <Text style={{ fontSize: 18, color: amount ? colors.textPrimary : colors.textSecondary, fontFamily: 'PlusJakartaSans_700Bold', marginRight: 4 }}>৳</Text>
                  <TextInput
                    value={amount}
                    onChangeText={onChangeAmount}
                    placeholder="0"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    style={{ flex: 1, fontSize: 22, color: colors.textPrimary, fontFamily: 'PlusJakartaSans_700Bold' }}
                  />
                </View>

                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 }}>
                  Fund from
                </Text>
                {sourceRow('Budget pool', formatTaka(availablePool), 'pool')}
                {sourceRow('Savings', formatTaka(availableSavings), 'savings')}

                {error && (
                  <View style={{ backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 12, marginTop: 6 }}>
                    <Text style={{ fontSize: 13, color: colors.error, fontFamily: 'PlusJakartaSans_500Medium' }}>{error}</Text>
                  </View>
                )}

                <Pressable
                  onPress={() => { onContinue(); setStep(2); }}
                  disabled={!canContinue || saving}
                  style={{ paddingVertical: 14, alignItems: 'center', borderRadius: 14, backgroundColor: colors.primary, opacity: canContinue && !saving ? 1 : 0.4 }}
                >
                  <Text style={{ fontSize: 15, color: '#fff', fontFamily: 'PlusJakartaSans_600SemiBold' }}>Continue →</Text>
                </Pressable>
              </View>
            ) : (
              <View>
                <View style={{ backgroundColor: colors.background, borderRadius: 12, padding: 14, marginBottom: 16, gap: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Name</Text>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }} numberOfLines={1}>{name.trim()}</Text>
                  </View>
                  <View style={{ height: 1, backgroundColor: colors.border }} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Amount</Text>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>{formatTaka(amountNum)}</Text>
                  </View>
                  <View style={{ height: 1, backgroundColor: colors.border }} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Source</Text>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.primary }}>{sourceLabel}</Text>
                  </View>
                  {sourceType === 'savings' && (
                    <>
                      <View style={{ height: 1, backgroundColor: colors.border }} />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Savings after</Text>
                        <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                          {projectedSavings !== null ? formatTaka(projectedSavings) : '—'}
                        </Text>
                      </View>
                    </>
                  )}
                  <View style={{ height: 1, backgroundColor: colors.border }} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Daily budget after</Text>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                      {projectedDaily !== null ? formatTaka(projectedDaily) : '—'}
                    </Text>
                  </View>
                </View>

                {isBelowAlert && (
                  <View style={{ backgroundColor: '#FFFBEB', borderRadius: 10, padding: 10, marginBottom: 16, borderWidth: 1, borderColor: '#FDE68A' }}>
                    <Text style={{ fontSize: 13, color: '#92400E', fontFamily: 'PlusJakartaSans_400Regular', lineHeight: 19 }}>
                      {`⚡ This drops your daily budget below the ${formatTaka(budgetAlert)} alert.`}
                    </Text>
                  </View>
                )}

                {sourceType === 'savings' && (
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 10, marginBottom: 16, borderWidth: 1, borderColor: '#BFDBFE' }}>
                    <Text style={{ fontSize: 13, color: '#1E40AF', fontFamily: 'PlusJakartaSans_400Regular', lineHeight: 19 }}>
                      {`This moves ${formatTaka(amountNum)} from your savings into the reservation.`}
                    </Text>
                  </View>
                )}

                {error && (
                  <View style={{ backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 16 }}>
                    <Text style={{ fontSize: 13, color: colors.error, fontFamily: 'PlusJakartaSans_500Medium' }}>{error}</Text>
                  </View>
                )}

                <View style={{ gap: 10 }}>
                  <Pressable
                    onPress={onConfirm}
                    disabled={saving}
                    style={{ paddingVertical: 14, alignItems: 'center', borderRadius: 14, backgroundColor: colors.primary, opacity: saving ? 0.6 : 1 }}
                  >
                    {saving
                      ? <ActivityIndicator color="#fff" />
                      : <Text style={{ fontSize: 15, color: '#fff', fontFamily: 'PlusJakartaSans_600SemiBold' }}>Create reservation</Text>
                    }
                  </Pressable>
                  <Pressable
                    onPress={() => setStep(1)}
                    disabled={saving}
                    style={{ paddingVertical: 14, alignItems: 'center', borderRadius: 14, borderWidth: 1.5, borderColor: colors.border }}
                  >
                    <Text style={{ fontSize: 15, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_600SemiBold' }}>Back</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
