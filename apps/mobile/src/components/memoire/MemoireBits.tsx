import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// "IA" marker on Items the AI created (FR-42: Mel always sees what it did).
export function AiBadge() {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={L().memoire.byAi}
      style={[styles.badge, { backgroundColor: theme.colors.surfaceOverlay }]}
    >
      <Text style={[styles.badgeText, { color: theme.colors.accentText }]}>{L().socle.hints.ai}</Text>
    </View>
  );
}

// Mémoire lives on the PC: same informational state as Esprit → Graphe.
export function MemoireOffline() {
  const theme = useTheme();
  const router = useRouter();
  return (
    <View style={styles.placeholder}>
      <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().memoire.needsPc}</Text>
      <Pressable
        accessibilityRole="button"
        style={[styles.cta, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
        onPress={() => router.push('/settings')}
      >
        <Text style={[styles.ctaText, { color: theme.colors.accentForeground }]}>{L().memoire.settings}</Text>
      </Pressable>
    </View>
  );
}

export function EmptyState({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.placeholder}>
      <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{text}</Text>
    </View>
  );
}

// A full-width "+ Ajouter…" row under a pane's filters.
export function AddRow({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.addRow, { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised }]}
      onPress={onPress}
    >
      <Icon name="plus" size={18} color={theme.colors.accentText} />
      <Text style={[styles.addText, { color: theme.colors.inkSecondary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderRadius: 9999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 16,
  },
  placeholderText: {
    fontSize: 15,
    textAlign: 'center',
  },
  cta: {
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: 'center',
  },
  ctaText: {
    fontWeight: '500',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  addText: {
    fontSize: 14,
  },
});
