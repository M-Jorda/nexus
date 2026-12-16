import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2: events carry the single accent (black text on orange).
export function EventChip({ title }: { title: string }) {
  const theme = useTheme();

  return (
    <Text
      numberOfLines={1}
      style={[
        styles.chip,
        { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.xs, color: theme.colors.accentForeground },
      ]}
    >
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  chip: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '500',
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginBottom: 2,
    overflow: 'hidden',
  },
});
