import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import type { Note, NoteImportance } from '@nexus/types';
import { useNoteGenres, useSetNoteChoice } from '../../hooks/useNoteGenres';
import { genreColor } from '../../lib/genre-colors';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Read when shown, in the language in use.
const importanceOptions = (): Array<{ value: NoteImportance; label: string }> => [
  { value: 'high', label: L().notes.place.important },
  { value: 'normal', label: L().notes.place.normal },
  { value: 'app', label: L().notes.place.app },
];

// Mel, 2026-10-05 — a note's place in Esprit, changed in one tap: its
// importance and its genre (or a new one, named here). Sent with the note.
export function NotePlace({ note }: { note: Note }) {
  const theme = useTheme();
  const { data: genres = [] } = useNoteGenres();
  const choose = useSetNoteChoice();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const active = genres.filter((genre) => genre.status === 'active');
  const importance = note.importance ?? 'normal';
  const soft = { color: theme.colors.inkSecondary };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, soft]}>{L().notes.place.importance}</Text>
      <View style={styles.row}>
        {importanceOptions().map(({ value, label }) => {
          const selected = value === importance;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => choose.mutate({ id: note.id, choice: { importance: value } })}
              style={[
                styles.pill,
                { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                selected && { backgroundColor: theme.colors.accent },
              ]}
            >
              <Text
                style={[styles.pillText, { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.section, soft]}>{L().notes.place.genre}</Text>
      <View style={styles.row}>
        {active.map((genre) => {
          const selected = genre.id === note.genreId;
          const colour = genreColor(genre.color, theme.scheme);
          return (
            <Pressable
              key={genre.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => choose.mutate({ id: note.id, choice: { genreId: genre.id } })}
              style={[styles.pill, { borderColor: colour }, selected && { backgroundColor: colour }]}
            >
              {!selected ? <View style={[styles.dot, { backgroundColor: colour }]} /> : null}
              <Text style={[styles.pillText, { color: selected ? theme.colors.surfaceBase : theme.colors.inkPrimary }]}>
                {genre.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() => setNaming(!naming)}
          style={[styles.pill, { borderColor: theme.colors.borderHairline }]}
        >
          <Text style={[styles.pillText, soft]}>{L().notes.place.other}</Text>
        </Pressable>
      </View>
      {naming ? (
        <View style={styles.row}>
          <TextField
            value={name}
            onChangeText={setName}
            placeholder={L().notes.place.genreName}
            placeholderTextColor={theme.colors.inkDisabled}
            maxLength={40}
            autoFocus
            style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!name.trim()}
            onPress={() => {
              choose.mutate({ id: note.id, choice: { newGenreName: name.trim() } });
              setNaming(false);
              setName('');
            }}
            style={[styles.ok, { backgroundColor: theme.colors.accent }, !name.trim() && styles.busy]}
          >
            <Text style={[styles.pillText, { color: theme.colors.accentForeground }]}>OK</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 36,
  },
  pillText: { fontSize: 13, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, minHeight: 44, paddingHorizontal: 12, fontSize: 15 },
  ok: { borderRadius: 10, paddingHorizontal: 18, justifyContent: 'center' },
  busy: { opacity: 0.6 },
});
