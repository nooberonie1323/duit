import { useThemeColors } from '@/contexts/theme';
import type { ReservationFundingSourceType } from '@/services/reservationCreateService';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const NAME_MAX_LENGTH = 40;

export interface NewReservationSourceOption {
  key: string;
  label: string;
  sourceType: ReservationFundingSourceType;
  sourceReservationId: number | null;
  available: number;
}

export interface NewReservationFundingLine {
  key: string;
  sourceType: ReservationFundingSourceType;
  sourceReservationId: number | null;
  amount: string;
}

interface Props {
  visible: boolean;
  name: string;
  onChangeName: (value: string) => void;
  amount: string;
  onChangeAmount: (value: string) => void;
  sourceOptions: NewReservationSourceOption[];
  fundingLines: NewReservationFundingLine[];
  onAddSource: (option: NewReservationSourceOption) => void;
  onChangeFundingAmount: (key: string, value: string) => void;
  onRemoveSource: (key: string) => void;
  fundedTotal: number;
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
  sourceOptions,
  fundingLines,
  onAddSource,
  onChangeFundingAmount,
  onRemoveSource,
  fundedTotal,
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
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<1 | 2>(1);

  // Every fresh open starts on the details step.
  useEffect(() => {
    if (visible) setStep(1);
  }, [visible]);

  const amountNum = parseFloat(amount) || 0;
  const isBelowAlert =
    budgetAlert > 0 &&
    projectedDaily !== null &&
    projectedDaily < budgetAlert;
  const hasPoolFunding = fundingLines.some((line) => line.sourceType === 'pool');
  const hasSavingsFunding = fundingLines.some((line) => line.sourceType === 'savings');
  const savingsTotal = fundingLines.reduce(
    (sum, line) => sum + (line.sourceType === 'savings' ? parseFloat(line.amount) || 0 : 0),
    0
  );
  const remainingAmount = Math.max(0, amountNum - fundedTotal);
  const isFullyFunded = amountNum > 0 && Math.abs(amountNum - fundedTotal) <= 0.005;

  function optionForLine(line: NewReservationFundingLine): NewReservationSourceOption | undefined {
    return sourceOptions.find((option) => option.key === line.key);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={{
          backgroundColor: colors.card,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          maxHeight: '90%',
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: Math.max(insets.bottom, 20),
        }}>
          <View style={{ alignItems: 'center', marginBottom: 12 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                {step === 1 ? 'New reservation' : 'Confirm reservation'}
              </Text>
              {step === 1 && (
                <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, marginTop: 2 }}>
                  Fund it from the pool, savings, or another reservation.
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={{ fontSize: 22, color: colors.textSecondary, lineHeight: 24, includeFontPadding: false }}>×</Text>
            </Pressable>
          </View>

          {step === 1 ? (
            <ScrollView
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: 12 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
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
                  marginBottom: 14,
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
                  Funding sources
                </Text>
                {sourceOptions.map((option) => {
                  const isAdded = fundingLines.some((line) => line.key === option.key);
                  const canAdd = option.available > 0 && !isAdded;
                  return (
                    <View
                      key={option.key}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        backgroundColor: colors.background,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: isAdded ? colors.primary : colors.border,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        marginBottom: 8,
                      }}
                    >
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }} numberOfLines={1}>
                          {option.label}
                        </Text>
                        <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, marginTop: 2 }}>
                          Available {formatTaka(option.available)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => onAddSource(option)}
                        disabled={!canAdd}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 10,
                          backgroundColor: canAdd ? colors.primary : 'transparent',
                          borderWidth: canAdd ? 0 : 1,
                          borderColor: colors.border,
                          opacity: canAdd ? 1 : 0.6,
                        }}
                      >
                        <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_600SemiBold', color: canAdd ? '#fff' : colors.textSecondary }}>
                          {isAdded ? 'Added' : 'Add'}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}

                {fundingLines.length > 0 && (
                  <View style={{ marginTop: 4, marginBottom: 8 }}>
                    <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textSecondary, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8 }}>
                      Selected sources
                    </Text>
                    {fundingLines.map((line) => {
                      const option = optionForLine(line);
                      const lineAmount = parseFloat(line.amount) || 0;
                      const overAllocated = option !== undefined && lineAmount > option.available + 0.005;
                      return (
                        <View
                          key={line.key}
                          style={{
                            backgroundColor: colors.background,
                            borderRadius: 12,
                            borderWidth: 1.5,
                            borderColor: overAllocated ? colors.error : colors.border,
                            paddingHorizontal: 14,
                            paddingVertical: 12,
                            marginBottom: 8,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <View style={{ flex: 1, marginRight: 10 }}>
                              <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary }} numberOfLines={1}>
                                {option?.label ?? line.key}
                              </Text>
                              <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, marginTop: 2 }}>
                                Available {formatTaka(option?.available ?? 0)}
                              </Text>
                            </View>
                            <Pressable onPress={() => onRemoveSource(line.key)} hitSlop={8}>
                              <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.error }}>Remove</Text>
                            </Pressable>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={{ fontSize: 16, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_700Bold', marginRight: 4 }}>৳</Text>
                            <TextInput
                              value={line.amount}
                              onChangeText={(value) => onChangeFundingAmount(line.key, value)}
                              placeholder="0"
                              placeholderTextColor={colors.textSecondary}
                              keyboardType="decimal-pad"
                              style={{ flex: 1, fontSize: 18, color: colors.textPrimary, fontFamily: 'PlusJakartaSans_700Bold' }}
                            />
                          </View>
                          {overAllocated && (
                            <Text style={{ fontSize: 12, color: colors.error, fontFamily: 'PlusJakartaSans_500Medium', marginTop: 6 }}>
                              Exceeds available {formatTaka(option?.available ?? 0)}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, marginBottom: error ? 8 : 14 }}>
                  <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_600SemiBold', color: isFullyFunded ? colors.primary : colors.textSecondary }}>
                    {`Funded ${formatTaka(fundedTotal)} of ${formatTaka(amountNum)}`}
                  </Text>
                  {isFullyFunded ? (
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.primary }}>✓ Fully funded</Text>
                  ) : amountNum > 0 ? (
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
                      {formatTaka(remainingAmount)} remaining
                    </Text>
                  ) : null}
                </View>

                {error && (
                  <View style={{ backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 12, marginTop: 6 }}>
                    <Text style={{ fontSize: 13, color: colors.error, fontFamily: 'PlusJakartaSans_500Medium' }}>{error}</Text>
                  </View>
                )}
              </ScrollView>
            ) : (
              <ScrollView
                style={{ flexShrink: 1 }}
                contentContainerStyle={{ paddingBottom: 12 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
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
                  {fundingLines.map((line) => {
                    const option = optionForLine(line);
                    const lineAmount = parseFloat(line.amount) || 0;
                    const leftover = (option?.available ?? 0) - lineAmount;
                    return (
                      <View key={line.key}>
                        <View style={{ height: 1, backgroundColor: colors.border }} />
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary, flex: 1, marginRight: 10 }} numberOfLines={1}>
                            {option?.label ?? line.key}
                          </Text>
                          <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                            {formatTaka(lineAmount)}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
                          <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>Left after</Text>
                          <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
                            {formatTaka(leftover)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                  {hasSavingsFunding && (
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

                {isBelowAlert && hasPoolFunding && (
                  <View style={{ backgroundColor: '#FFFBEB', borderRadius: 10, padding: 10, marginBottom: 16, borderWidth: 1, borderColor: '#FDE68A' }}>
                    <Text style={{ fontSize: 13, color: '#92400E', fontFamily: 'PlusJakartaSans_400Regular', lineHeight: 19 }}>
                      {`⚡ This drops your daily budget below the ${formatTaka(budgetAlert)} alert.`}
                    </Text>
                  </View>
                )}

                {hasSavingsFunding && (
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 10, marginBottom: 16, borderWidth: 1, borderColor: '#BFDBFE' }}>
                    <Text style={{ fontSize: 13, color: '#1E40AF', fontFamily: 'PlusJakartaSans_400Regular', lineHeight: 19 }}>
                      {`This moves ${formatTaka(savingsTotal)} from your savings into the reservation.`}
                    </Text>
                  </View>
                )}

                {error && (
                  <View style={{ backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 16 }}>
                    <Text style={{ fontSize: 13, color: colors.error, fontFamily: 'PlusJakartaSans_500Medium' }}>{error}</Text>
                  </View>
                )}
              </ScrollView>
            )}

            <View style={{ paddingTop: 12 }}>
              {step === 1 ? (
                <Pressable
                  onPress={() => { onContinue(); setStep(2); }}
                  disabled={!canContinue || saving}
                  style={{ paddingVertical: 14, alignItems: 'center', borderRadius: 14, backgroundColor: colors.primary, opacity: canContinue && !saving ? 1 : 0.4 }}
                >
                  <Text style={{ fontSize: 15, color: '#fff', fontFamily: 'PlusJakartaSans_600SemiBold' }}>Continue →</Text>
                </Pressable>
              ) : (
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
              )}
            </View>
        </View>
      </View>
    </Modal>
  );
}
