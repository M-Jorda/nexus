import { useId, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/useTheme';
import { useAccueilCard } from './AccueilCardContext';

interface TileProps {
  label: string;
  right?: ReactNode;
  onPress?: () => void;
  // Spoken summary of the whole tile (its graphics are hidden from TalkBack).
  accessibilityLabel: string;
  // Secondary controls inside the tile (e.g. the measure pill) are hidden
  // from TalkBack with the rest of its content: expose them as actions.
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

// DESIGN.md v2 → Tile (Accueil, "Widgets doux" D3): the only gradient in the
// system — a soft 160° diagonal from surfaceOverlay to surfaceRaised — with
// a hairline border, radius 20, and a header row (label left, context right).
// The whole tile is one tap target leading to its place (DL-V2-15); on
// Accueil a long press opens the layout editor (AccueilCardContext).
export function Tile({
  label,
  right,
  onPress,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction,
  style,
  children,
}: TileProps) {
  const theme = useTheme();
  const gradientId = `tile${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { onLongPress } = useAccueilCard();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      onLayout={(event) => setSize(event.nativeEvent.layout)}
      style={({ pressed }) => [
        styles.tile,
        { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
        pressed && onPress ? styles.pressed : null,
        style,
      ]}
    >
      {size.width > 0 ? (
        <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height} pointerEvents="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor={theme.colors.surfaceOverlay} />
              <Stop offset="1" stopColor={theme.colors.surfaceRaised} />
            </LinearGradient>
          </Defs>
          <Rect width={size.width} height={size.height} fill={`url(#${gradientId})`} />
        </Svg>
      ) : null}
      <View style={styles.header} importantForAccessibility="no-hide-descendants">
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
        {right}
      </View>
      <View importantForAccessibility="no-hide-descendants">{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    overflow: 'hidden',
    minHeight: 48,
  },
  pressed: {
    opacity: 0.8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 8,
  },
  label: {
    fontSize: 12,
  },
});
