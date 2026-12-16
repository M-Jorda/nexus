import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useNoteGenres, useSetNoteChoice } from '../../src/hooks/useNoteGenres';
import { useNotesList } from '../../src/hooks/useNotes';
import { genreColor } from '../../src/lib/genre-colors';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-10-05 — the notes the AI hesitated on: its suggestions (a genre
// still "nouveau" is created once picked), or a name of Mel's own. The
// choice is shown at once and sent with the note (offline too). Mel,
// 2026-10-21: any existing genre can be picked (« Autre genre… »), a new one
// only last; and a note written for the app stays out of the genres.
export default function SortNotesScreen() {
  const theme = useTheme();
  const { data: notes = [] } = useNotesList();
  const { data: genres = [] } = useNoteGenres();
  const choose = useSetNoteChoice();
  // The note whose other genres are open, and the new name being typed.
  const [other, setOther] = useState<{ id: string; naming: boolean; name: string } | null>(null);
  const byId = new Map(genres.map((genre) => [genre.id, genre]));
  const active = genres.filter((genre) => genre.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const toFile = notes.filter((note) => !note.archivedAt && (note.genreProposal?.options.length ?? 0) > 0);
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  const option = (key: string, label: string, onPress: () => void, colour?: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.option, { borderColor: colour ?? theme.colors.borderHairline }]}
    >
      {colour ? <View style={[styles.dot, { backgroundColor: colour }]} /> : null}
      <Text style={[styles.optionText, colour ? ink : soft]}>{label}</Text>
    </Pressable>
  );

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {toFile.length === 0 ? (
        <Text style={[styles.text, soft]}>{L().notes.sort.allFiled}</Text>
      ) : (
        <Text style={[styles.text, soft]}>{L().notes.sort.hint}</Text>
      )}
      {toFile.map((note) => {
        const suggested = (note.genreProposal?.options ?? []).filter((id) => byId.has(id));
        const open = other?.id === note.id;
        const pick = (genreId: string) => {
          choose.mutate({ id: note.id, choice: { genreId } });
          setOther(null);
        };
        return (
          <View key={note.id} style={[styles.card, { borderColor: theme.colors.borderHairline }]}>
            <Text style={[styles.note, ink]} numberOfLines={4}>
              {note.content}
            </Text>
            <View style={styles.options}>
              {suggested.map((id) => {
                const genre = byId.get(id)!;
                return option(
                  id,
                  `${genre.name}${genre.status === 'proposed' ? ' · nouveau' : ''}`,
                  () => pick(id),
                  genreColor(genre.color, theme.scheme),
                );
              })}
              {open
                ? null
                : option('other', L().notes.sort.other, () => setOther({ id: note.id, naming: false, name: '' }))}
            </View>
            {open ? (
              <View style={styles.options}>
                {active
                  .filter((genre) => !suggested.includes(genre.id))
                  .map((genre) =>
                    option(genre.id, genre.name, () => pick(genre.id), genreColor(genre.color, theme.scheme)),
                  )}
                {other.naming
                  ? null
                  : option('new', L().notes.sort.newGenre, () => setOther({ id: note.id, naming: true, name: '' }))}
              </View>
            ) : null}
            {open && other.naming ? (
              <View style={styles.row}>
                <TextField
                  value={other.name}
                  onChangeText={(name) => setOther({ id: note.id, naming: true, name })}
                  placeholder={L().notes.sort.newGenreName}
                  placeholderTextColor={theme.colors.inkDisabled}
                  maxLength={40}
                  autoFocus
                  style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!other.name.trim()}
                  onPress={() => {
                    choose.mutate({ id: note.id, choice: { newGenreName: other.name.trim() } });
                    setOther(null);
                  }}
                  style={[styles.ok, { backgroundColor: theme.colors.accent }, !other.name.trim() && styles.busy]}
                >
                  <Text style={[styles.optionText, { color: theme.colors.accentForeground }]}>OK</Text>
                </Pressable>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => choose.mutate({ id: note.id, choice: { importance: 'app' } })}
              style={styles.skip}
            >
              <Text style={[styles.skipText, { color: theme.colors.accentText }]}>{L().notes.sort.skip}</Text>
            </Pressable>
          </View>
        );
      })}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  text: { fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  note: { fontSize: 15, lineHeight: 21 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 38,
  },
  optionText: { fontSize: 14, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, minHeight: 44, paddingHorizontal: 12, fontSize: 15 },
  ok: { borderRadius: 10, paddingHorizontal: 18, justifyContent: 'center' },
  busy: { opacity: 0.6 },
  skip: { alignSelf: 'flex-start', paddingVertical: 4 },
  skipText: { fontSize: 14, fontWeight: '600' },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
