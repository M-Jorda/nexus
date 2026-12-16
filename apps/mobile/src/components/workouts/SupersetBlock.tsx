import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { WorkoutExercise } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// A superset's rounds: as many as its longest exercise has sets; a round is
// done once every exercise having that set has it checked.
export function supersetRounds(entries: WorkoutExercise[]): { done: number; total: number } {
  const total = Math.max(0, ...entries.map((entry) => entry.sets.length));
  let done = 0;
  for (let round = 0; round < total; round += 1) {
    const complete = entries.every((entry) => {
      const set = entry.sets[round];
      return !set || set.completedAt !== null;
    });
    if (!complete) break;
    done += 1;
  }
  return { done, total };
}

// Mel, 2026-10-06 — a superset in the session's list: its exercises framed
// together, the rounds done, and (while editing) one more exercise in it.
export function SupersetBlock({
  entries,
  onAddExercise,
  onSave,
  children,
}: {
  entries: WorkoutExercise[];
  onAddExercise?: () => void;
  // Mel, 2026-11-04: keep it to bring into other sessions.
  onSave?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { done, total } = supersetRounds(entries);
  return (
    <View style={[styles.block, { borderLeftColor: theme.colors.accent }]}>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: theme.colors.accentText }]}
        >{`SUPERSET · ${entries.length} EXERCICES${total > 0 ? ` · TOUR ${Math.min(done + 1, total)}/${total}` : ''}${total > 0 && done === total ? ' ✓' : ''}`}</Text>
        {onSave ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().sport.savedSupersets.saveLabel}
            hitSlop={8}
            style={styles.save}
            onPress={onSave}
          >
            <Text style={[styles.saveText, { color: theme.colors.accentText }]}>{L().sport.savedSupersets.save}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
      {onAddExercise ? (
        <Pressable accessibilityRole="button" style={styles.add} onPress={onAddExercise}>
          <Text style={[styles.addText, { color: theme.colors.accentText }]}>{L().sport.bits.addToSuperset}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderLeftWidth: 3, marginLeft: 8, marginBottom: 12, paddingTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexShrink: 1, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginLeft: 12, marginBottom: 6 },
  save: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 8, marginBottom: 6 },
  saveText: { fontSize: 13, fontWeight: '600' },
  add: { minHeight: 44, justifyContent: 'center', marginLeft: 16 },
  addText: { fontSize: 15, fontWeight: '600' },
});
