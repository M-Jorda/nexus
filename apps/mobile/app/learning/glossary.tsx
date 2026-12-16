import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import type { TechTermEntry } from '@nexus/types';
import { useGlossary } from '../../src/hooks/useLearning';
import { TermBubble } from '../../src/components/learning/TermBubble';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Mel, 2026-09-28 — every term met in the lessons, in English, French and
// Spanish (kept on the phone).
export default function GlossaryScreen() {
  const theme = useTheme();
  const { data: terms = [] } = useGlossary();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<TechTermEntry | null>(null);
  const needle = normalize(query.trim());
  const shown = needle
    ? terms.filter((term) => [term.en, term.fr, term.es].some((word) => normalize(word).includes(needle)))
    : terms;

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surfaceBase }]}>
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder={L().savoir.more.searchTerm}
        placeholderTextColor={theme.colors.inkDisabled}
        style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
      />
      <FlatList
        data={shown}
        keyExtractor={(term) => term.key}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.colors.inkSecondary }]}>
            {terms.length === 0 ? L().savoir.more.termsLater : L().savoir.more.noTerm}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
            onPress={() => setOpen(item)}
          >
            <Text style={[styles.term, { color: theme.colors.inkPrimary }]}>{item.en}</Text>
            <Text style={[styles.others, { color: theme.colors.inkSecondary }]}>
              {item.fr} · {item.es}
            </Text>
          </Pressable>
        )}
      />
      <TermBubble term={open} lang="fr" onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 8,
  },
  empty: { textAlign: 'center', marginTop: 24 },
  row: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  term: { fontSize: 16, fontWeight: '600' },
  others: { fontSize: 13, marginTop: 2 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
