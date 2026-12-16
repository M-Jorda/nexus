import { todayDateKey } from '../../lib/format';
import { useBodyDays } from '../../health/body-composition';
import { bodyInsights } from '../../health/body-rules';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NutritionTargets, PersonalInfo } from '@nexus/types';
import { useUpdateNutritionTargets, useUpdatePersonalInfo } from '../../hooks/useUser';
import { balancingCarbs, CALORIE_FLOOR, checkTargets, suggestTargets } from '../../lib/nutrition-summary';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';

const FIELDS: Array<{ key: keyof NutritionTargets; unit: string }> = [
  { key: 'calories', unit: 'kcal' },
  { key: 'protein', unit: 'g' },
  { key: 'carbs', unit: 'g' },
  { key: 'fat', unit: 'g' },
];

// Daily targets; "Proposer" starts from the resting expenditure — the day's
// activity is added on top by the calorie budget (Epic 13).
// Mel, 2026-10-04: the real metabolism and the chosen deficit are their own
// fields — calories = metabolism − deficit (either way: typing the calories
// moves the deficit), and the current weight milestone proposes a deficit.
export function NutritionTargetsSheet({
  open,
  current,
  suggestion,
  info = null,
  goalDeficit = null,
  onClose,
}: {
  open: boolean;
  current: NutritionTargets | null;
  suggestion: { restingKcal: number; weightKg: number } | null;
  info?: PersonalInfo | null;
  // What the current milestone asks for, and how to say it.
  goalDeficit?: { kcal: number; label: string } | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const update = useUpdateNutritionTargets();
  const updateInfo = useUpdatePersonalInfo();
  // Mel, 2026-11-03: the scale's lean mass sets the protein (2.2 g/kg of it).
  const body = useBodyDays();
  const leanProtein = bodyInsights(body, todayDateKey()).proteinGrams;
  const [bmrText, setBmrText] = useState('');
  const [deficitText, setDeficitText] = useState('');
  const toNumber = (text: string): number | null => {
    const value = Number(text.replace(',', '.').trim());
    return text.trim() !== '' && Number.isFinite(value) ? Math.round(value) : null;
  };
  const bmr = toNumber(bmrText);
  const deficit = toNumber(deficitText);
  // Metabolism and deficit both known: the calories follow them.
  const setCaloriesFrom = (nextBmr: number | null, nextDeficit: number | null) => {
    if (nextBmr !== null && nextDeficit !== null) {
      setTexts((current) => ({ ...current, calories: String(nextBmr - nextDeficit) }));
    }
  };
  const [texts, setTexts] = useState<Record<keyof NutritionTargets, string>>({
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
  });
  const [error, setError] = useState<string | null>(null);

  const fill = (targets: NutritionTargets) =>
    setTexts({
      calories: String(targets.calories),
      protein: String(targets.protein),
      carbs: String(targets.carbs),
      fat: String(targets.fat),
    });

  useEffect(() => {
    if (open) {
      setError(null);
      setBmrText(info?.bmrKcal != null ? String(info.bmrKcal) : '');
      setDeficitText(
        info?.dailyDeficitKcal != null
          ? String(info.dailyDeficitKcal)
          : info?.bmrKcal != null && current
            ? String(info.bmrKcal - current.calories)
            : '',
      );
      if (current) {
        fill(current);
      } else if (suggestion) {
        fill(suggestTargets(suggestion.restingKcal, suggestion.weightKg, leanProtein));
      }
    }
    // Not on `info`: the profile refreshing must not wipe what is being typed.
  }, [open, current, suggestion]);

  // Live check: do the macros add up to the calories, and are they sane?
  const typed = Object.fromEntries(
    FIELDS.map(({ key }) => [key, Number(texts[key].replace(',', '.')) || 0]),
  ) as unknown as NutritionTargets;
  const check =
    typed.calories > 0
      ? checkTargets(typed, suggestion?.weightKg ?? null, bmr ?? suggestion?.restingKcal ?? null)
      : null;

  function save(): void {
    const values = Object.fromEntries(
      FIELDS.map(({ key }) => [key, Number(texts[key].replace(',', '.'))]),
    ) as unknown as NutritionTargets;
    if (!(values.calories > 0) || FIELDS.some(({ key }) => !Number.isFinite(values[key]) || values[key] < 0)) {
      setError(L().repas.targets.impossible);
      return;
    }
    if (values.calories < CALORIE_FLOOR) {
      setError(L().repas.targets.floor);
      return;
    }
    if (
      (bmrText.trim() !== '' && (bmr === null || bmr < 800 || bmr > 5000)) ||
      (deficit !== null && Math.abs(deficit) > 1500)
    ) {
      setError(L().repas.targets.bmrRange);
      return;
    }
    if (bmr !== (info?.bmrKcal ?? null) || deficit !== (info?.dailyDeficitKcal ?? null)) {
      updateInfo.mutate(
        { bmrKcal: bmr, dailyDeficitKcal: bmr !== null ? deficit : null },
        { onError: () => Alert.alert(L().repas.targets.title, L().repas.targets.bmrRefused) },
      );
    }
    // Shown at once, sent when the PC answers (useUser.ts).
    update.mutate(values, {
      onError: () => Alert.alert(L().repas.targets.title, L().repas.targets.targetsRefused),
    });
    onClose();
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().repas.targets.sheetTitle}</Text>
        <View style={styles.grid}>
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.targets.bmr}</Text>
            <TextField
              accessibilityLabel={L().repas.targets.bmrLabel}
              value={bmrText}
              placeholder={suggestion ? `≈ ${Math.round(suggestion.restingKcal)}` : undefined}
              placeholderTextColor={theme.colors.inkDisabled}
              onChangeText={(text) => {
                setBmrText(text);
                setError(null);
                setCaloriesFrom(toNumber(text), deficit);
              }}
              keyboardType="number-pad"
              style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().repas.targets.deficit}</Text>
            <TextField
              accessibilityLabel={L().repas.targets.deficitLabel}
              value={deficitText}
              onChangeText={(text) => {
                setDeficitText(text);
                setError(null);
                setCaloriesFrom(bmr, toNumber(text));
              }}
              keyboardType="numbers-and-punctuation"
              style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
            />
          </View>
        </View>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {bmr !== null && deficit !== null
            ? L().repas.targets.formula(formatNumber(bmr), formatNumber(deficit))
            : L().repas.targets.formulaEmpty}
        </Text>
        {goalDeficit ? (
          <Pressable
            accessibilityRole="button"
            style={styles.link}
            onPress={() => {
              setDeficitText(String(goalDeficit.kcal));
              const base = bmr ?? (suggestion ? Math.round(suggestion.restingKcal) : null);
              if (bmr === null && base !== null) setBmrText(String(base));
              setCaloriesFrom(base, goalDeficit.kcal);
            }}
          >
            <Text style={{ color: theme.colors.accentText }}>
              {L().repas.targets.stepDeficit(goalDeficit.label, formatNumber(goalDeficit.kcal))}
            </Text>
          </Pressable>
        ) : null}
        <View style={styles.grid}>
          {FIELDS.map(({ key, unit }) => {
            const label = L().common.nutrients[key];
            return (
              <View key={key} style={styles.field}>
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  {label.toUpperCase()} ({unit})
                </Text>
                <TextField
                  accessibilityLabel={label}
                  value={texts[key]}
                  onChangeText={(text) => {
                    setTexts((current) => ({ ...current, [key]: text }));
                    setError(null);
                    // Typed calories move the deficit (the metabolism stays).
                    const typedKcal = toNumber(text);
                    if (key === 'calories' && bmr !== null && typedKcal !== null)
                      setDeficitText(String(bmr - typedKcal));
                  }}
                  keyboardType="decimal-pad"
                  style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
                />
              </View>
            );
          })}
        </View>
        {check ? (
          <View style={[styles.check, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <View style={styles.iconRow}>
              <Icon
                name={check.consistent ? 'check' : 'alert'}
                size={16}
                color={check.consistent ? theme.colors.successText : theme.colors.warning}
              />
              <Text
                style={{
                  flex: 1,
                  color: check.consistent ? theme.colors.successText : theme.colors.warning,
                  fontWeight: '600',
                }}
              >
                {L().repas.targets.macrosMake(
                  formatNumber(check.macroKcal),
                  formatNumber(typed.calories),
                  `${check.diffPercent > 0 ? '+' : ''}${check.diffPercent}`,
                )}
              </Text>
            </View>
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().repas.targets.atwater}</Text>
            {check.warnings.map((warning) => (
              <View key={warning} style={styles.iconRow}>
                <Icon name="alert" size={14} color={theme.colors.warning} />
                <Text style={[styles.hint, { flex: 1, color: theme.colors.warning }]}>{warning}</Text>
              </View>
            ))}
            {!check.consistent ? (
              <Pressable
                accessibilityRole="button"
                style={styles.link}
                onPress={() => setTexts((current) => ({ ...current, carbs: String(balancingCarbs(typed)) }))}
              >
                <Text style={{ color: theme.colors.accentText }}>
                  {L().repas.targets.balanceCarbs(balancingCarbs(typed))}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {suggestion ? (
          <Pressable
            accessibilityRole="button"
            style={styles.link}
            onPress={() => fill(suggestTargets(suggestion.restingKcal, suggestion.weightKg, leanProtein))}
          >
            <Text style={{ color: theme.colors.accentText }}>
              {L().repas.targets.suggest(Math.round(suggestion.restingKcal), Boolean(leanProtein))}
            </Text>
          </Pressable>
        ) : null}
        {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={update.isPending && !update.isPaused}
          style={[
            styles.save,
            { backgroundColor: theme.colors.accent },
            update.isPending && !update.isPaused && styles.disabled,
          ]}
          onPress={() => void save()}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  iconRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  backdrop: { flex: 1 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { width: '47%', gap: 4 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  link: { minHeight: 44, justifyContent: 'center' },
  check: { borderRadius: 12, padding: 12, gap: 4 },
  hint: { fontSize: 12 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
