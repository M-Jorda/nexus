import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { ExerciseTrackingType, type Exercise } from '@nexus/types';
import * as trainingRepo from '../../offline/training-repo';
import { toNameKey } from '../../offline/name-key';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { todayDateKey } from '../../lib/format';
import { trainingErrorMessage } from './trainingErrors';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { TRACKING_CHOICES } from '../../lib/exercise-types';
import { L } from '../../i18n';

const RECENT_LIMIT = 8;

type Row = { kind: 'header'; label: string } | { kind: 'exercise'; section: string; exercise: Exercise };

// DL-UX-15 picker: search, then recently used exercises, then the whole
// catalog A→Z. No match → "Créer « … »" with its tracking type.
export function ExercisePickerSheet({
  open,
  workoutId,
  onClose,
  onPick,
  filter,
}: {
  open: boolean;
  workoutId: string;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
  // Story 32.1: restricts what is offered (swap: same type, not the exercise itself) and
  // hides "Créer".
  filter?: (exercise: Exercise) => boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // KeyboardAvoidingView does nothing here on Android: lift the sheet by what
  // the keyboard covers, measured.
  const keyboard = useKeyboardOverlap();
  const { height: windowHeight } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The existing exercise (archived ones included) a "Créer" collided with.
  const [duplicate, setDuplicate] = useState<Exercise | null>(null);
  const busy = useRef(false);

  const { data: fullCatalog = [] } = useQuery({
    queryKey: [...TRAINING_KEY, 'exercises'],
    queryFn: () => trainingRepo.listExercises(),
    enabled: open,
  });
  const { data: recentIds = [] } = useQuery({
    queryKey: [...TRAINING_KEY, 'recent-exercises', workoutId],
    queryFn: () =>
      trainingRepo.listRecentExerciseIds(RECENT_LIMIT, { excludeWorkoutId: workoutId, today: todayDateKey() }),
    enabled: open,
  });

  const catalog = useMemo(() => (filter ? fullCatalog.filter(filter) : fullCatalog), [fullCatalog, filter]);
  const key = toNameKey(query.trim());
  const rows = useMemo<Row[]>(() => {
    if (key) {
      return catalog
        .filter((exercise) => toNameKey(exercise.name).includes(key))
        .map((exercise) => ({ kind: 'exercise' as const, section: 'search', exercise }));
    }
    const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));
    const recent = recentIds.flatMap((id) => {
      const exercise = byId.get(id);
      return exercise ? [{ kind: 'exercise' as const, section: 'recent', exercise }] : [];
    });
    return [
      ...(recent.length > 0 ? [{ kind: 'header' as const, label: L().sport.picker.recent }, ...recent] : []),
      { kind: 'header' as const, label: L().sport.more.allExercises },
      ...catalog.map((exercise) => ({ kind: 'exercise' as const, section: 'all', exercise })),
    ];
  }, [catalog, recentIds, key]);

  const exactMatch = catalog.find((exercise) => toNameKey(exercise.name) === key);
  const existing = exactMatch ?? duplicate;

  function reset(): void {
    setQuery('');
    setCreating(false);
    setError(null);
    setDuplicate(null);
  }

  function close(): void {
    reset();
    onClose();
  }

  function pick(exerciseId: string): void {
    reset();
    onPick(exerciseId);
  }

  async function create(trackingType: ExerciseTrackingType, restSeconds: number | null): Promise<void> {
    if (busy.current) {
      return;
    }
    busy.current = true;
    try {
      pick(await trainingRepo.createExercise({ name: query, trackingType, restSeconds }));
    } catch (err) {
      if (err instanceof trainingRepo.DuplicateExerciseError) {
        // The catalog here may be stale or hide an archived one: find it.
        const all = await trainingRepo.listExercises({ includeArchived: true }).catch(() => []);
        const found = all.find((exercise) => toNameKey(exercise.name) === key) ?? null;
        setDuplicate(found);
        setError(L().sport.errors.exists(found?.name ?? query.trim()));
      } else {
        setError(trainingErrorMessage(err));
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={close}
      />
      <View
        ref={keyboard.ref}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 8,
            maxHeight: Math.min(560 + keyboard.overlap, windowHeight * 0.9),
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.picker.title}</Text>
        <TextField
          accessibilityLabel={L().sport.picker.searchLabel}
          value={query}
          placeholder={L().sport.picker.search}
          placeholderTextColor={theme.colors.inkDisabled}
          autoFocus
          onChangeText={(text) => {
            setQuery(text);
            setCreating(false);
            setError(null);
            setDuplicate(null);
          }}
          style={[styles.search, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
        />

        {key && !existing && !filter ? (
          creating ? (
            <View style={styles.types}>
              {TRACKING_CHOICES.map((choice) => (
                <Pressable
                  key={choice.type}
                  accessibilityRole="button"
                  accessibilityLabel={L().sport.picker.createAs(query.trim(), choice.label)}
                  style={[styles.type, { borderColor: theme.colors.borderHairline }]}
                  onPress={() => void create(choice.type, choice.restSeconds)}
                >
                  <Text style={[styles.typeText, { color: theme.colors.inkPrimary }]}>{choice.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Pressable accessibilityRole="button" style={styles.row} onPress={() => setCreating(true)}>
              <Text style={[styles.createText, { color: theme.colors.accentText }]} numberOfLines={1}>
                Créer « {query.trim()} »
              </Text>
            </Pressable>
          )
        ) : null}

        {error ? (
          <View style={styles.errorRow}>
            <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
              {error}
            </Text>
            {existing ? (
              <Pressable accessibilityRole="button" style={styles.use} onPress={() => pick(existing.id)}>
                <Text style={[styles.createText, { color: theme.colors.accentText }]}>{L().sport.picker.use}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <FlatList
          data={rows}
          keyboardShouldPersistTaps="handled"
          style={styles.list}
          keyExtractor={(row) => (row.kind === 'header' ? `h-${row.label}` : `${row.section}-${row.exercise.id}`)}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <Text style={[styles.header, { color: theme.colors.inkSecondary }]}>{item.label}</Text>
            ) : (
              <Pressable accessibilityRole="button" style={styles.row} onPress={() => pick(item.exercise.id)}>
                <Text style={[styles.rowText, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                  {item.exercise.name}
                </Text>
              </Pressable>
            )
          }
        />
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  search: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  list: {
    flexGrow: 0,
  },
  header: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
    paddingTop: 12,
    paddingBottom: 4,
  },
  row: {
    minHeight: 48,
    justifyContent: 'center',
  },
  rowText: {
    fontSize: 16,
  },
  createText: {
    fontSize: 16,
    fontWeight: '600',
  },
  types: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  type: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  typeText: {
    fontSize: 15,
    fontWeight: '500',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  error: {
    flex: 1,
    fontSize: 13,
  },
  use: {
    minHeight: 48,
    justifyContent: 'center',
  },
});
