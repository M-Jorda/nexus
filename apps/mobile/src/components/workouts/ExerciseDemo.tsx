import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Exercise } from '@nexus/types';
import { classifyMuscles } from '../../training/coach-ai';
import { loadCatalogEntry, type CatalogEntry } from '../../training/exercise-catalog';
import { ExerciseOwnPhoto } from './ExerciseOwnPhoto';
import * as trainingRepo from '../../offline/training-repo';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-06 — the exercise's demonstration from free-exercise-db, only
// when asked for (nothing is downloaded before): the start and end photos,
// level, equipment and the steps in French.
export function ExerciseDemo({ exercise, onChanged }: { exercise: Exercise; onChanged: () => void }) {
  const theme = useTheme();
  const [entry, setEntry] = useState<CatalogEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  const catalogId = exercise.muscles?.catalogId;

  async function show(): Promise<void> {
    if (!catalogId) return;
    setLoading(true);
    setError(null);
    try {
      setEntry(await loadCatalogEntry(catalogId));
    } catch (err) {
      setError(err instanceof Error ? err.message : L().sport.demo.loadFailed);
    } finally {
      setLoading(false);
    }
  }

  async function search(): Promise<void> {
    setLoading(true);
    setError(null);
    // Not looked for (again): the AI matches it now.
    const fresh = exercise.muscles ? { ...exercise.muscles } : null;
    if (fresh) delete fresh.catalogId;
    const saved = await classifyMuscles([{ ...exercise, muscles: fresh }]).catch(() => 0);
    setLoading(false);
    if (saved === 0) setError(L().sport.demo.searchFailed);
    onChanged();
  }

  async function notThisOne(): Promise<void> {
    if (!exercise.muscles) return;
    await trainingRepo.setExerciseMuscles(exercise.id, { ...exercise.muscles, catalogId: null });
    setEntry(null);
    onChanged();
  }

  const button = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      disabled={loading}
      style={[styles.button, { borderColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
      onPress={onPress}
    >
      {loading ? (
        <ActivityIndicator color={theme.colors.accentText} />
      ) : (
        <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{label}</Text>
      )}
    </Pressable>
  );

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().sport.demo.title}</Text>
      {catalogId === undefined ? (
        <>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().sport.demo.notSearched}</Text>
          <ExerciseOwnPhoto exerciseId={exercise.id} />
          {button(L().sport.demo.searchNow, () => void search())}
        </>
      ) : catalogId === null ? (
        <>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().sport.demo.none}</Text>
          <ExerciseOwnPhoto exerciseId={exercise.id} />
          {button(L().sport.demo.searchAgain, () => void search())}
        </>
      ) : !entry ? (
        <>
          {button(L().sport.demo.show, () => void show())}
          {/* Offline: my own photo needs no network. */}
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => setOwnOpen((open) => !open)}>
            <Text style={{ color: theme.colors.inkSecondary, fontSize: 13 }}>{L().sport.ownPhoto.title}</Text>
          </Pressable>
          {ownOpen ? <ExerciseOwnPhoto exerciseId={exercise.id} /> : null}
        </>
      ) : entry.images.length === 0 ? (
        // The match has no photo: my own takes its place.
        <>
          <Text style={[styles.name, { color: theme.colors.inkPrimary }]}>{entry.name}</Text>
          <ExerciseOwnPhoto exerciseId={exercise.id} />
          {entry.instructions.map((line, index) => (
            <Text key={index} style={[styles.step, { color: theme.colors.inkPrimary }]}>
              {index + 1}. {line}
            </Text>
          ))}
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => void notThisOne()}>
            <Text style={{ color: theme.colors.inkSecondary, fontSize: 13 }}>{L().sport.demo.wrong}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={[styles.name, { color: theme.colors.inkPrimary }]}>{entry.name}</Text>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
            {[entry.level, entry.equipment].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.photos}>
            {entry.images.slice(0, 2).map((uri, index) => (
              <Image
                key={uri}
                accessibilityLabel={index === 0 ? L().sport.demo.start : L().sport.demo.end}
                source={{ uri }}
                style={[styles.photo, { borderRadius: theme.rounded.md, backgroundColor: theme.colors.surfaceOverlay }]}
                resizeMode="cover"
              />
            ))}
          </View>
          {entry.instructions.map((line, index) => (
            <Text key={index} style={[styles.step, { color: theme.colors.inkPrimary }]}>
              {index + 1}. {line}
            </Text>
          ))}
          <Text style={[styles.source, { color: theme.colors.inkDisabled }]}>
            {L().sport.demo.source(!!entry.french)}
          </Text>
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => void notThisOne()}>
            <Text style={{ color: theme.colors.inkSecondary, fontSize: 13 }}>{L().sport.demo.wrong}</Text>
          </Pressable>
          {/* The catalogue photo stays; my own is one discreet tap away. */}
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => setOwnOpen((open) => !open)}>
            <Text style={{ color: theme.colors.inkSecondary, fontSize: 13 }}>{L().sport.ownPhoto.title}</Text>
          </Pressable>
          {ownOpen ? <ExerciseOwnPhoto exerciseId={exercise.id} /> : null}
        </>
      )}
      {error ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  hint: { fontSize: 12 },
  name: { fontSize: 16, fontWeight: '700' },
  button: { minHeight: 44, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  photos: { flexDirection: 'row', gap: 8 },
  photo: { flex: 1, aspectRatio: 0.85 },
  step: { fontSize: 13, lineHeight: 19 },
  source: { fontSize: 11 },
  link: { minHeight: 40, justifyContent: 'center' },
});
