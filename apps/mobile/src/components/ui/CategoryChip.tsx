import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

// DESIGN.md v2 (DL-V2-25): one accent only — tags, emotions and relation
// types are neutral chips, no per-module tint.
export function CategoryChip({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: theme.colors.surfaceOverlay }]}>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
});
