import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon, type IconName } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';

// One line of the Aujourd'hui card: an icon, a short label, the day's figure
// or state, a tap to its place. Each feature brings its own (src/features/today.ts).
export function TodayLine({
  icon,
  label,
  text,
  onPress,
  done = false,
  lines = 1,
}: {
  icon: IconName;
  label: string;
  text: string;
  onPress: () => void;
  done?: boolean;
  lines?: number;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${text}`}
      style={styles.line}
      onPress={onPress}
    >
      <Icon name={icon} size={18} color={done ? theme.colors.successText : theme.colors.inkSecondary} />
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <Text numberOfLines={lines} style={[styles.text, { color: theme.colors.inkPrimary }]}>
        {text}
      </Text>
      <Icon name={done ? 'check' : 'chevronRight'} size={16} color={theme.colors.inkDisabled} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  label: { width: 56, fontSize: 13 },
  text: { flex: 1, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
