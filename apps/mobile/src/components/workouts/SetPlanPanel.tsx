import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ExerciseLoadUnit } from '@nexus/types';
import { TextField } from '../ui/TextField';
import {
  PLAN_FIELDS,
  SET_PLAN_KINDS,
  planSets,
  type PlanField,
  type PlannedSet,
  type SetPlanKind,
} from '../../lib/set-plans';
import { fromUnit, loadText, toUnit, weightUnit, withLoadUnit } from '../../lib/units';
import { formatNumber } from '../../i18n/format';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-12-03 — the ⋯ menu's « Générer »: a plan of sets from one or
// two numbers (lib/set-plans.ts), seen before it is written.
export function SetPlanPanel({
  doneSets,
  onApply,
  loadUnit,
}: {
  // Story 32.1: the exercise's own load unit (absent: the app's).
  loadUnit?: ExerciseLoadUnit | null;
  // The sets already checked, which stay.
  doneSets: number;
  // totalReps: the plan's aim when it is a total (else null).
  onApply: (sets: PlannedSet[], totalReps: number | null) => void;
}) {
  const theme = useTheme();
  const t = L().sport.setPlan;
  const [kind, setKind] = useState<SetPlanKind>('ladder');
  const [texts, setTexts] = useState<Partial<Record<PlanField, string>>>({});

  const fields = PLAN_FIELDS[kind];
  const textOf = (field: PlanField) => texts[field] ?? fields.find((entry) => entry.field === field)?.initial ?? '';
  const { sets, preview, values } = withLoadUnit(loadUnit, () => {
    const values: Partial<Record<PlanField, number>> = {};
    for (const { field } of fields) {
      const text = textOf(field).replace(',', '.');
      if (text === '') continue;
      const value = Number(text);
      // A load is typed in the phone's unit, kept in kg.
      if (Number.isFinite(value)) values[field] = field === 'load' ? fromUnit(value) : value;
    }
    // A dropped load rounded to half a unit (kg or lb).
    const sets = planSets(kind, values, (kg) => fromUnit(Math.round(toUnit(kg) * 2) / 2));
    const preview = sets
      .map((set) =>
        set.weightKg !== undefined
          ? `${loadText(set.weightKg)}${set.reps !== undefined ? ` × ${set.reps}` : ''}`
          : String(set.reps ?? ''),
      )
      .join(' · ');
    return { sets, preview, values };
  });
  const reps = sets.reduce((sum, set) => sum + (set.reps ?? 0), 0);

  function choose(next: SetPlanKind): void {
    setKind(next);
    setTexts({});
  }

  return (
    <View style={[styles.panel, { borderColor: theme.colors.borderHairline }]}>
      <View style={styles.chips}>
        {SET_PLAN_KINDS.map((option) => {
          const on = option === kind;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[
                styles.chip,
                { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
                on && { backgroundColor: theme.colors.accent },
              ]}
              onPress={() => choose(option)}
            >
              <Text style={[styles.chipText, { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
                {t.kinds[option]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{t.examples[kind]}</Text>

      <View style={styles.fields}>
        {fields.map(({ field, optional }, index) => {
          const label = field === 'load' ? t.fields.load(withLoadUnit(loadUnit, weightUnit)) : t.fields[field];
          return (
            <View key={field} style={styles.field}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                {optional ? `${label} ${t.optional}` : label}
              </Text>
              <TextField
                accessibilityLabel={label}
                value={textOf(field)}
                onChangeText={(text) =>
                  setTexts((current) => ({
                    ...current,
                    [field]: text.replace(field === 'load' ? /[^0-9.,]/g : /[^0-9]/g, ''),
                  }))
                }
                keyboardType={field === 'load' ? 'decimal-pad' : 'number-pad'}
                maxLength={field === 'total' ? 4 : field === 'load' ? 6 : 3}
                autoFocus={index === 0}
                style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
              />
            </View>
          );
        })}
      </View>

      <Text style={[styles.preview, { color: sets.length ? theme.colors.inkPrimary : theme.colors.inkSecondary }]}>
        {sets.length ? `${preview}\n${t.summary(sets.length, reps)}` : t.incomplete}
      </Text>
      {doneSets > 0 ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{t.keepsDone(doneSets)}</Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={sets.length === 0}
        style={[
          styles.button,
          { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent },
          sets.length === 0 && styles.disabled,
        ]}
        onPress={() => onApply(sets, kind === 'total' ? (values.total ?? null) : null)}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
          {t.create(sets.length, formatNumber(reps))}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipText: { fontSize: 14, fontWeight: '500' },
  fields: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, gap: 4 },
  label: { fontSize: 11, fontWeight: '500', letterSpacing: 0.3 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, fontSize: 18 },
  hint: { fontSize: 12 },
  preview: { fontSize: 14 },
  button: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  buttonText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.4 },
});
