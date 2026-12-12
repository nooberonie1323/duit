import { useThemeColors } from '@/contexts/theme';
import { type ColorTokens } from '@/constants/theme';
import {
  getReservationsHistory,
  type ArchivedReservationHistory,
  type ReservationDeletionHistory,
  type ReservationsHistoryData,
} from '@/services/reservationHistoryService';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function formatMoney(amount: number): string {
  return `৳${Math.floor(amount).toLocaleString()}`;
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function destinationLabel(destination: string | null): string {
  return destination === 'savings' ? 'Move to savings' : 'Back to budget';
}

export default function ReservationsHistoryScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const db = useSQLiteContext();

  const [data, setData] = useState<ReservationsHistoryData>({ archived: [], deletions: [] });
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async () => {
    setHasError(false);
    try {
      const history = await getReservationsHistory(db);
      setData(history);
    } catch {
      setHasError(true);
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const isEmpty = data.archived.length === 0 && data.deletions.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
          paddingBottom: 14,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Pressable onPress={() => router.back()} hitSlop={12} style={{ paddingRight: 12 }}>
          <Text style={{ fontSize: 24, color: colors.textSecondary, fontFamily: 'PlusJakartaSans_500Medium' }}>
            ‹
          </Text>
        </Pressable>
        <Text
          style={{
            flex: 1,
            fontSize: 20,
            fontFamily: 'PlusJakartaSans_800ExtraBold',
            color: colors.textPrimary,
            letterSpacing: -0.5,
          }}
          numberOfLines={1}
        >
          Reservations history
        </Text>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : hasError ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
          <Text
            style={{
              fontSize: 15,
              fontFamily: 'PlusJakartaSans_600SemiBold',
              color: colors.textPrimary,
              marginBottom: 8,
              textAlign: 'center',
            }}
          >
            Could not load reservations history.
          </Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              load();
            }}
            style={{
              paddingHorizontal: 20,
              paddingVertical: 12,
              borderRadius: 14,
              backgroundColor: colors.primary,
            }}
          >
            <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: '#fff' }}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
          }}
        >
          {isEmpty ? (
            <View
              style={{
                backgroundColor: colors.card,
                borderRadius: 20,
                padding: 24,
                marginTop: 12,
                ...shadowStyle,
              }}
            >
              <Text
                style={{
                  fontSize: 15,
                  fontFamily: 'PlusJakartaSans_600SemiBold',
                  color: colors.textPrimary,
                  textAlign: 'center',
                }}
              >
                No archived or deleted reservations yet.
              </Text>
            </View>
          ) : (
            <>
              {data.archived.length > 0 && (
                <View style={{ marginBottom: 24 }}>
                  <Text style={sectionLabel(colors)}>Archived</Text>
                  {data.archived.map(item => (
                    <ArchivedCard key={item.id} item={item} />
                  ))}
                </View>
              )}

              {data.deletions.length > 0 && (
                <View>
                  <Text style={sectionLabel(colors)}>Deleted</Text>
                  {data.deletions.map(item => (
                    <DeletedCard key={item.id} item={item} />
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function ArchivedCard({ item }: { item: ArchivedReservationHistory }) {
  const colors = useThemeColors();
  const reason = item.delete_reason?.trim() ?? '';

  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        ...shadowStyle,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text
            style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text
            style={{
              fontSize: 12,
              fontFamily: 'PlusJakartaSans_400Regular',
              color: colors.textSecondary,
              marginTop: 2,
            }}
          >
            Archived {formatDate(item.archived_at)}
          </Text>
        </View>
        <Text style={{ fontSize: 16, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
          {formatMoney(item.amount)}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
            Original
          </Text>
          <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary, marginTop: 2 }}>
            {formatMoney(item.amount)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
            Spent
          </Text>
          <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary, marginTop: 2 }}>
            {formatMoney(item.spent)}
          </Text>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 12 }} />

      <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_500Medium', color: colors.textSecondary }}>
        {destinationLabel(item.delete_destination)}
      </Text>
      {reason ? (
        <Text
          style={{
            fontSize: 13,
            fontFamily: 'PlusJakartaSans_400Regular',
            color: colors.textPrimary,
            marginTop: 4,
          }}
        >
          {reason}
        </Text>
      ) : null}

      {item.transactions.length > 0 && (
        <View style={{ marginTop: 14 }}>
          <Text
            style={{
              fontSize: 11,
              fontFamily: 'PlusJakartaSans_600SemiBold',
              color: colors.textSecondary,
              letterSpacing: 0.8,
              textTransform: 'uppercase',
              marginBottom: 4,
            }}
          >
            History
          </Text>
          {item.transactions.map((transaction, index) => (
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
                  {transaction.type === 'spend' ? 'Spent' : 'Sent to pool'} · {formatDate(transaction.created_at)}
                </Text>
                {transaction.note ? (
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: 'PlusJakartaSans_400Regular',
                      color: colors.textSecondary,
                      marginTop: 1,
                    }}
                  >
                    {transaction.note}
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}>
                {formatMoney(transaction.amount)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function DeletedCard({ item }: { item: ReservationDeletionHistory }) {
  const colors = useThemeColors();
  const reason = item.reason.trim();
  const movedDestination = item.destination === 'savings' ? 'savings' : 'budget';

  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        ...shadowStyle,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text
            style={{ fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold', color: colors.textPrimary }}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text
            style={{
              fontSize: 12,
              fontFamily: 'PlusJakartaSans_400Regular',
              color: colors.textSecondary,
              marginTop: 2,
            }}
          >
            Deleted {formatDate(item.created_at)}
          </Text>
        </View>
        {item.was_mistake === 1 ? (
          <View
            style={{
              backgroundColor: colors.primaryLight,
              borderRadius: 20,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.primary }}>
              Mistake corrected
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
            Original
          </Text>
          <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary, marginTop: 2 }}>
            {formatMoney(item.original_amount)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_400Regular', color: colors.textSecondary }}>
            Spent
          </Text>
          <Text style={{ fontSize: 14, fontFamily: 'PlusJakartaSans_600SemiBold', color: colors.textPrimary, marginTop: 2 }}>
            {formatMoney(item.spent_amount)}
          </Text>
        </View>
      </View>

      <Text
        style={{
          fontSize: 13,
          fontFamily: 'PlusJakartaSans_500Medium',
          color: colors.textPrimary,
          marginTop: 12,
        }}
      >
        {formatMoney(item.remaining_moved)} moved to {movedDestination}
      </Text>

      {reason ? (
        <Text
          style={{
            fontSize: 13,
            fontFamily: 'PlusJakartaSans_400Regular',
            color: colors.textSecondary,
            marginTop: 4,
          }}
        >
          {reason}
        </Text>
      ) : null}
    </View>
  );
}

const shadowStyle = {
  shadowColor: '#000',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
};

function sectionLabel(colors: ColorTokens) {
  return {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans_600SemiBold' as const,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
    color: colors.textSecondary,
    marginBottom: 8,
    marginLeft: 4,
  };
}
