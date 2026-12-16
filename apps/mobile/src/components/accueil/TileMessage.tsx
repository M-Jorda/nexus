import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/useTheme';

// A tile's missing-data / error line (EXPERIENCE.md → Missing-data prompt):
// muted text, or accentText when it is the action ("Réessayer", a prompt
// that opens the place that fixes it). The tile itself is the tap target.
export function TileMessage({ text, action, accent }: { text: string; action?: string; accent?: boolean }) {
  const theme = useTheme();
  return (
    <Text style={[styles.text, { color: accent ? theme.colors.accentText : theme.colors.inkSecondary }]}>
      {text}
      {action ? <Text style={{ color: theme.colors.accentText }}> {action}</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: 13,
    lineHeight: 18,
  },
});
