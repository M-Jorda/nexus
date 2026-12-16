import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-11 — a Poids block's title: a tap folds or unfolds it, a long
// press opens « Ranger » (the blocks dragged into place). Drawn like the
// weigh-ins' own « HISTORIQUE ▸ ».
export function FoldHeader({
  title,
  folded,
  onToggle,
  onArrange,
}: {
  title: string;
  folded: boolean;
  onToggle: () => void;
  onArrange: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: !folded }}
      accessibilityLabel={`${title}. ${folded ? L().common.unfold : L().common.fold}.`}
      accessibilityHint={L().common.arrangeHint}
      accessibilityActions={[{ name: 'longpress', label: L().common.arrange }]}
      onAccessibilityAction={(event) => event.nativeEvent.actionName === 'longpress' && onArrange()}
      style={styles.header}
      onPress={onToggle}
      onLongPress={onArrange}
      delayLongPress={350}
    >
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{title.toUpperCase()}</Text>
      <Text style={[styles.chevron, { color: theme.colors.accentText }]}>{folded ? '▸' : '▾'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    minHeight: 40,
  },
  title: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  chevron: { fontSize: 16, fontWeight: '700' },
});
