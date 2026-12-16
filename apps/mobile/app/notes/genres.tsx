import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { GENRE_COLORS, type NoteGenre } from '@nexus/types';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useGenreAction, useNoteGenres } from '../../src/hooks/useNoteGenres';
import { useNotesList } from '../../src/hooks/useNotes';
import { COLOR_NAMES, genreColor } from '../../src/lib/genre-colors';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-10-05 — Esprit's genres: the first set the AI proposes (keep or
// drop each), then Mel's own — renamed, recoloured, merged, removed (its
// notes go back to the AI). Mel, 2026-10-12: edited on the phone, with or
// without the PC (sent by the sync).
export default function GenresScreen() {
  const theme = useTheme();
  const { data: genres = [] } = useNoteGenres();
  const { data: notes = [] } = useNotesList();
  const action = useGenreAction();
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const proposed = genres.filter((genre) => genre.status === 'proposed');
  const active = genres.filter((genre) => genre.status === 'active');
  const count = (id: string) => notes.filter((note) => note.genreId === id).length;
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  const button = (label: string, onPress: () => void, tone: 'primary' | 'plain' | 'danger' = 'plain') => (
    <Pressable
      accessibilityRole="button"
      disabled={action.isPending}
      onPress={onPress}
      style={[
        styles.button,
        tone === 'primary'
          ? { backgroundColor: theme.colors.accent }
          : { borderWidth: 1, borderColor: tone === 'danger' ? theme.colors.danger : theme.colors.borderHairline },
        action.isPending && styles.busy,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          {
            color:
              tone === 'primary'
                ? theme.colors.accentForeground
                : tone === 'danger'
                  ? theme.colors.danger
                  : theme.colors.inkPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  const swatch = (genre: NoteGenre) => (
    <View style={[styles.swatch, { backgroundColor: genreColor(genre.color, theme.scheme) }]} />
  );

  function remove(genre: NoteGenre): void {
    Alert.alert(L().notes.genres.deleteTitle(genre.name), L().notes.genres.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().common.delete, style: 'destructive', onPress: () => action.mutate((api) => api.remove(genre.id)) },
    ]);
  }

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {proposed.length > 0 ? (
        <View style={styles.block}>
          <Text style={[styles.section, soft]}>{L().notes.genres.proposed}</Text>
          <Text style={[styles.text, soft]}>
            Garde ceux qui te parlent ; tu pourras les renommer ensuite. Tes notes y seront rangées.
          </Text>
          {proposed.map((genre) => (
            <View key={genre.id} style={[styles.card, { borderColor: theme.colors.borderHairline }]}>
              <View style={styles.row}>
                {swatch(genre)}
                <Text style={[styles.name, ink]}>{genre.name}</Text>
              </View>
              {genre.description ? <Text style={[styles.text, soft]}>{genre.description}</Text> : null}
              <View style={styles.row}>
                <View style={styles.flex}>
                  {button(L().notes.genres.keep, () => action.mutate((api) => api.accept(genre.id)), 'primary')}
                </View>
                <View style={styles.flex}>
                  {button(L().notes.genres.remove, () => action.mutate((api) => api.remove(genre.id)))}
                </View>
              </View>
            </View>
          ))}
          {proposed.length > 1
            ? button(
                L().notes.genres.keepAll,
                () => action.mutate(async (api) => Promise.all(proposed.map((genre) => api.accept(genre.id)))),
                'primary',
              )
            : null}
        </View>
      ) : null}

      <View style={styles.block}>
        <Text style={[styles.section, soft]}>{L().notes.genres.yours}</Text>
        {active.length === 0 ? <Text style={[styles.text, soft]}>{L().notes.genres.none}</Text> : null}
        {active.map((genre) => {
          const expanded = open === genre.id;
          return (
            <View key={genre.id} style={[styles.card, { borderColor: theme.colors.borderHairline }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => {
                  setOpen(expanded ? null : genre.id);
                  setName(genre.name);
                }}
                style={styles.row}
              >
                {swatch(genre)}
                <Text style={[styles.name, ink, styles.flex]}>{genre.name}</Text>
                <Text style={[styles.text, soft]}>{L().notes.genres.notes(count(genre.id))}</Text>
              </Pressable>
              {genre.description ? <Text style={[styles.text, soft]}>{genre.description}</Text> : null}
              {expanded ? (
                <View style={styles.block}>
                  <View style={styles.row}>
                    <TextField
                      value={name}
                      onChangeText={setName}
                      maxLength={40}
                      style={[
                        styles.input,
                        styles.flex,
                        { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary },
                      ]}
                    />
                    {button(L().notes.genres.rename, () =>
                      action.mutate((api) => api.update(genre.id, { name: name.trim() })),
                    )}
                  </View>
                  <View style={styles.colors}>
                    {GENRE_COLORS.map((color) => (
                      <Pressable
                        key={color}
                        accessibilityRole="radio"
                        accessibilityLabel={COLOR_NAMES[color]}
                        accessibilityState={{ selected: color === genre.color }}
                        onPress={() => action.mutate((api) => api.update(genre.id, { color }))}
                        style={[
                          styles.color,
                          { backgroundColor: genreColor(color, theme.scheme) },
                          color === genre.color && { borderColor: theme.colors.inkPrimary, borderWidth: 3 },
                        ]}
                      />
                    ))}
                  </View>
                  {active.length > 1 ? (
                    <>
                      <Text style={[styles.text, soft]}>{L().notes.genres.mergeInto}</Text>
                      <View style={styles.colors}>
                        {active
                          .filter((other) => other.id !== genre.id)
                          .map((other) => (
                            <Pressable
                              key={other.id}
                              accessibilityRole="button"
                              onPress={() => action.mutate((api) => api.merge(genre.id, other.id))}
                              style={[styles.pill, { borderColor: genreColor(other.color, theme.scheme) }]}
                            >
                              <Text style={[styles.pillText, ink]}>{other.name}</Text>
                            </Pressable>
                          ))}
                      </View>
                    </>
                  ) : null}
                  {button(L().notes.genres.deleteGenre, () => remove(genre), 'danger')}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {action.isError ? (
        <Text style={[styles.text, { color: theme.colors.danger }]}>
          {action.error instanceof Error && action.error.message ? action.error.message : L().notes.genres.failed}
        </Text>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 24, paddingBottom: 48 },
  block: { gap: 10 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700' },
  text: { fontSize: 13, lineHeight: 19 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 44, paddingHorizontal: 12, fontSize: 15 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  color: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: 'transparent' },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  pillText: { fontSize: 13, fontWeight: '600' },
  button: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  buttonText: { fontSize: 14, fontWeight: '700' },
  busy: { opacity: 0.6 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
