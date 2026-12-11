import { useThemeColors } from '@/contexts/theme';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Pressable, Text } from 'react-native';

interface Props {
  deletionId: number | null;
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
  undoing?: boolean;
  bottomOffset?: number;
}

const VISIBLE_DURATION = 6000;
const FADE_DURATION = 200;

export function UndoToast({
  deletionId,
  message,
  onUndo,
  onDismiss,
  undoing = false,
  bottomOffset = 100,
}: Props) {
  const colors = useThemeColors();
  const opacity = useRef(new Animated.Value(0)).current;
  const onDismissRef = useRef(onDismiss);
  const onUndoRef = useRef(onUndo);
  onDismissRef.current = onDismiss;
  onUndoRef.current = onUndo;

  useEffect(() => {
    if (deletionId === null) {
      opacity.stopAnimation();
      opacity.setValue(0);
      return;
    }

    opacity.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(opacity, {
        toValue: 1,
        duration: FADE_DURATION,
        useNativeDriver: true,
      }),
      Animated.delay(VISIBLE_DURATION),
      Animated.timing(opacity, {
        toValue: 0,
        duration: FADE_DURATION,
        useNativeDriver: true,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished) onDismissRef.current();
    });

    return () => {
      animation.stop();
    };
  }, [deletionId, opacity]);

  if (deletionId === null) return null;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        bottom: bottomOffset,
        left: 16,
        right: 16,
        backgroundColor: '#1F2937',
        borderRadius: 12,
        paddingVertical: 12,
        paddingHorizontal: 16,
        opacity,
        zIndex: 999,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <Text
        style={{
          color: '#fff',
          fontSize: 13,
          fontFamily: 'PlusJakartaSans_500Medium',
          flexShrink: 1,
          marginRight: 12,
        }}
        numberOfLines={2}
      >
        {message}
      </Text>

      {undoing ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Pressable onPress={onUndoRef.current} hitSlop={8} accessibilityRole="button">
          <Text
            style={{
              color: colors.primary,
              fontSize: 13,
              fontFamily: 'PlusJakartaSans_700Bold',
            }}
          >
            Undo
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
}
