import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  DEFAULT_REPS_MAX,
  DEFAULT_SETS_MAX,
  EXERCISE_EQUIPMENT,
  type Exercise,
  type ExerciseLoadUnit,
  type ExerciseSettings,
} from '@nexus/types';
import { TextField } from '../ui/TextField';
import { RestChoice } from './RestChoice';
import * as trainingRepo from '../../offline/training-repo';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Story 32.1 (a) — the exercise's own settings: equipment, rest between sets,
// load unit, default sets and reps, favourite, archived. All written locally
// (training-repo) and synced like the rest of the exercise.
export function ExerciseSettingsCard({ exercise, onChanged }: { exercise: Exercise; onChanged: () => void }) {
  const theme = useTheme();
  const texts = L().sport.exerciseSheet;
  const settings = exercise.settings ?? {};
  const [sets, setSets] = useState(settings.defaultSets ? String(settings.defaultSets) : '');
  const [reps, setReps] = useState(settings.defaultReps ? String(settings.defaultReps) : '');
  const [error, setError] = useState(false);
  const countsReps = exercise.trackingType === 'WEIGHT_REPS' || exercise.trackingType === 'BODYWEIGHT_REPS';

  // Another device's change, or ours coming back from the sync.
  useEffect(() => {
    setSets(settings.defaultSets ? String(settings.defaultSets) : '');
    setReps(settings.defaultReps ? String(settings.defaultReps) : '');
  }, [settings.defaultSets, settings.defaultReps]);

  // Leaving the screen with a count still being typed: save it (unmount).
  const pending = useRef({ sets, reps, commit: (_f: 'defaultSets' | 'defaultReps', _t: string, _m: number) => {} });
  useEffect(
    () => () => {
      const { sets: s, reps: r, commit: save } = pending.current;
      save('defaultSets', s, DEFAULT_SETS_MAX);
      save('defaultReps', r, DEFAULT_REPS_MAX);
    },
    [],
  );

  async function run(action: () => Promise<void>): Promise<void> {
    setError(false);
    try {
      await action();
      onChanged();
    } catch (err) {
      console.warn('Exercise settings', err);
      setError(true);
    }
  }

  const change = (patch: ExerciseSettings): Promise<void> =>
    run(() => trainingRepo.setExerciseSettings(exercise.id, patch));

  // A count typed: empty clears it, anything out of bounds is put back.
  function commit(field: 'defaultSets' | 'defaultReps', text: string, max: number): void {
    const value = text.trim() === '' ? null : Number(text);
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > max)) {
      setSets(settings.defaultSets ? String(settings.defaultSets) : '');
      setReps(settings.defaultReps ? String(settings.defaultReps) : '');
      return;
    }
    if (value === (settings[field] ?? null)) return;
    void change({ [field]: value });
  }

  pending.current = { sets, reps, commit };

  const chip = (key: string, selected: boolean, text: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={text}
      hitSlop={4}
      style={[
        styles.chip,
        { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
        selected && { backgroundColor: theme.colors.accent },
      ]}
      onPress={onPress}
    >
      <Text
        numberOfLines={1}
        style={[styles.chipText, { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }]}
      >
        {text}
      </Text>
    </Pressable>
  );

  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  const toggle = (text: string, hint: string | null, value: boolean, onValueChange: (value: boolean) => void) => (
    <View style={styles.toggle}>
      <View style={styles.toggleText}>
        <Text style={[styles.toggleLabel, { color: theme.colors.inkPrimary }]}>{text}</Text>
        {hint ? <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{hint}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={text}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: theme.colors.accent, false: theme.colors.surfaceOverlay }}
        thumbColor={theme.colors.inkPrimary}
      />
    </View>
  );

  const unitChoices: Array<[ExerciseLoadUnit | null, string]> = [
    [null, texts.unitApp],
    ['kg', 'kg'],
    ['lb', 'lb'],
  ];

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{texts.settingsTitle}</Text>

      {toggle(texts.favourite, null, settings.favourite === true, (value) => void change({ favourite: value }))}

      {label(texts.equipment)}
      <View style={styles.chips}>
        {chip('none', !settings.equipment, texts.equipmentNone, () => void change({ equipment: null }))}
        {EXERCISE_EQUIPMENT.map((id) =>
          chip(id, settings.equipment === id, texts.equipmentNames[id], () => void change({ equipment: id })),
        )}
      </View>

      <RestChoice
        label={texts.rest}
        current={exercise.restSeconds}
        onChoose={(seconds) => void run(() => trainingRepo.setExerciseRest(exercise.id, seconds))}
      />

      {label(texts.loadUnit)}
      <View style={styles.chips}>
        {unitChoices.map(([unit, text]) =>
          chip(String(unit), (settings.loadUnit ?? null) === unit, text, () => void change({ loadUnit: unit })),
        )}
      </View>

      {countsReps ? (
        <>
          <View style={styles.counts}>
            <View style={styles.count}>
              {label(texts.defaultSets)}
              <TextField
                accessibilityLabel={texts.defaultSets}
                value={sets}
                onChangeText={(text) => setSets(text.replace(/\D/g, '').slice(0, 2))}
                onEndEditing={() => commit('defaultSets', sets, DEFAULT_SETS_MAX)}
                onBlur={() => commit('defaultSets', sets, DEFAULT_SETS_MAX)}
                placeholder={texts.notSet}
                placeholderTextColor={theme.colors.inkDisabled}
                keyboardType="number-pad"
                style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
              />
            </View>
            <View style={styles.count}>
              {label(texts.defaultReps)}
              <TextField
                accessibilityLabel={texts.defaultReps}
                value={reps}
                onChangeText={(text) => setReps(text.replace(/\D/g, '').slice(0, 3))}
                onEndEditing={() => commit('defaultReps', reps, DEFAULT_REPS_MAX)}
                onBlur={() => commit('defaultReps', reps, DEFAULT_REPS_MAX)}
                placeholder={texts.notSet}
                placeholderTextColor={theme.colors.inkDisabled}
                keyboardType="number-pad"
                style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
              />
            </View>
          </View>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.defaultsHint}</Text>
        </>
      ) : null}

      {toggle(
        texts.archived,
        texts.archivedHint,
        exercise.archived,
        (value) => void run(() => trainingRepo.updateExercise(exercise.id, { archived: value })),
      )}

      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: theme.colors.danger }]}>
          {texts.failed}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  title: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.3, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 13 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleText: { flex: 1 },
  toggleLabel: { fontSize: 15 },
  hint: { fontSize: 12 },
  counts: { flexDirection: 'row', gap: 12 },
  count: { flex: 1, gap: 4 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 15 },
});
