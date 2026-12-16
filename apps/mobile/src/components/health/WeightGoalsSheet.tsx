import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WeightGoal } from '@nexus/types';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { planWeightGoal, type WeightPlan } from '../../lib/weight-plan-ai';
import { formatKg, parseWeightKg, todayDateKey } from '../../lib/format';
import { goalPlans, isMajor, type GoalPlan } from '../../lib/weight-goals';
import { shortWeekLabel } from '../../lib/weight-weeks';
import { DateField } from '../ui/DateField';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';
import { formatWeight, weightUnit } from '../../lib/units';

const signedKg = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : '±'}${formatWeight(Math.abs(kg))}`;

// Mel, 2026-10-04 — several dated weight milestones (78 kg end of November,
// then 75 kg…): each says the pace it asks for, the daily deficit, and
// whether that's realistic next to the current pace.
export function WeightGoalsSheet({
  open,
  goals: saved,
  currentKg,
  firstKg,
  paceKgPerWeek,
  onClose,
}: {
  open: boolean;
  goals: WeightGoal[];
  currentKg: number | null;
  firstKg: number | null;
  // The last 4 weeks' pace, when known.
  paceKgPerWeek: number | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const update = useUpdatePersonalInfo();
  const [goals, setGoals] = useState<WeightGoal[]>([]);
  const [kgText, setKgText] = useState('');
  const [date, setDate] = useState('');
  const { data: me } = useMe();
  const [finalKgText, setFinalKgText] = useState('');
  const [finalDate, setFinalDate] = useState('');
  const [plan, setPlan] = useState<WeightPlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setGoals(saved);
      setKgText('');
      setDate('');
      setFinalKgText('');
      setFinalDate('');
      setPlan(null);
      setPlanError(null);
    }
    // Not on `saved`: a refresh must not drop the milestones being edited.
  }, [open]);

  const today = todayDateKey();
  const plans = goalPlans(goals, currentKg, firstKg, today);
  const kg = parseWeightKg(kgText);
  const canAdd = kg !== null && date !== '' && !goals.some((goal) => goal.date === date);

  // Mel, 2026-10-10: a milestone minor or major, and a major one's reward.
  function change(index: number, patch: Partial<WeightGoal>): void {
    setGoals((current) => current.map((goal, i) => (i === index ? { ...goal, ...patch } : goal)));
  }

  function add(): void {
    if (kg === null || !canAdd) return;
    setGoals((current) => [...current, { weightKg: kg, date }].sort((a, b) => a.date.localeCompare(b.date)));
    setKgText('');
    setDate('');
  }

  const finalKg = parseWeightKg(finalKgText);
  const canPlan = finalKg !== null && finalDate !== '' && currentKg !== null && !planning;

  async function cut(): Promise<void> {
    if (!canPlan || finalKg === null || currentKg === null) return;
    setPlanning(true);
    setPlanError(null);
    setPlan(null);
    try {
      setPlan(
        await planWeightGoal({
          currentKg,
          targetKg: finalKg,
          targetDate: finalDate,
          today,
          info: me?.personalInfo,
          paceKgPerWeek,
        }),
      );
    } catch (err) {
      setPlanError(err instanceof Error && err.message ? err.message : L().poids.goals.aiFailed);
    } finally {
      setPlanning(false);
    }
  }

  function save(): void {
    const last = goals[goals.length - 1];
    // The single goal the rest of NEXUS reads follows the last milestone.
    update.mutate(
      {
        weightGoals: goals.filter((goal) => goal.date !== ''),
        targetWeightKg: last?.weightKg ?? null,
        targetWeightDate: last?.date || null,
      },
      {
        onError: () => Alert.alert(L().poids.goals.title, L().poids.goals.refused),
      },
    );
    onClose();
  }

  function detail(plan: GoalPlan): string {
    if (plan.status === 'reached') return L().poids.goals.reached;
    if (plan.status === 'past') return L().poids.goals.past;
    if (plan.status === 'no-date') return L().poids.goals.noDate;
    const pace = L().poids.goals.pace(signedKg(plan.kgPerWeek), signedKg(plan.kgPerMonth), formatKg(plan.fromKg));
    const energy =
      plan.deficitKcal >= 0
        ? L().poids.goals.deficit(formatNumber(plan.deficitKcal))
        : L().poids.goals.surplus(formatNumber(-plan.deficitKcal));
    const advice = plan.status === 'too-fast' ? L().poids.goals.tooFast : '';
    const now = plan.current && paceKgPerWeek !== null ? L().poids.goals.currentPace(signedKg(paceKgPerWeek)) : '';
    return `${pace} · ${energy}.${advice}${now}`;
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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().poids.goals.sheetTitle}</Text>
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {/* Mel, 2026-10-06: a final goal the AI cuts into milestones. */}
          <View style={[styles.final, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <Text style={[styles.finalTitle, { color: theme.colors.inkPrimary }]}>{L().poids.goals.final}</Text>
            <View style={styles.addRow}>
              <View style={styles.kgField}>
                <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>{L().poids.goals.target}</Text>
                <TextField
                  accessibilityLabel={L().poids.goals.target}
                  value={finalKgText}
                  onChangeText={setFinalKgText}
                  placeholder={weightUnit()}
                  placeholderTextColor={theme.colors.inkDisabled}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    {
                      borderColor: theme.colors.borderHairline,
                      borderRadius: theme.rounded.md,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                />
              </View>
              <View style={styles.dateField}>
                <DateField
                  label={L().poids.goals.by}
                  value={finalDate}
                  onChange={setFinalDate}
                  minimumDate={today}
                  placeholder={L().poids.goals.date}
                />
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={!canPlan}
              style={[
                styles.cut,
                {
                  borderColor: canPlan ? theme.colors.accent : theme.colors.borderHairline,
                  borderRadius: theme.rounded.md,
                },
              ]}
              onPress={() => void cut()}
            >
              <Text style={{ color: canPlan ? theme.colors.accentText : theme.colors.inkDisabled, fontWeight: '600' }}>
                {planning ? L().poids.goals.cutting : L().poids.goals.cut}
              </Text>
            </Pressable>
            {currentKg === null ? (
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().poids.goals.needWeighIn}</Text>
            ) : null}
            {planError ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{planError}</Text> : null}
            {plan ? (
              <View style={styles.plan}>
                <Text
                  style={[
                    styles.verdict,
                    {
                      color:
                        plan.feasibility === 'safe'
                          ? theme.colors.successText
                          : plan.feasibility === 'fast'
                            ? theme.colors.warning
                            : theme.colors.danger,
                    },
                  ]}
                >
                  {L().poids.goals.feasibility[plan.feasibility]}
                </Text>
                {plan.message ? (
                  <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>{plan.message}</Text>
                ) : null}
                {plan.steps.map((step) => (
                  <View key={step.date} style={styles.planRow}>
                    <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                      {step.major ? '★ ' : ''}
                      {shortWeekLabel(step.date)}
                    </Text>
                    <Text style={[styles.planKg, { color: theme.colors.inkPrimary }]}>
                      {formatWeight(step.weightKg)}
                    </Text>
                  </View>
                ))}
                {plan.steps.length > 0 ? (
                  <View style={styles.planActions}>
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.use, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
                      onPress={() => {
                        setGoals(plan.steps);
                        setPlan(null);
                      }}
                    >
                      <Text style={{ color: theme.colors.accentForeground, fontWeight: '600' }}>
                        {L().poids.goals.useSteps(plan.steps.length)}
                      </Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" style={styles.link} onPress={() => setPlan(null)}>
                      <Text style={{ color: theme.colors.inkSecondary }}>{L().common.cancel}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {plans.length === 0 ? (
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
              {currentKg === null ? L().poids.goals.noPace : L().poids.goals.none}
            </Text>
          ) : (
            plans.map((plan, index) => (
              <View
                key={`${plan.date}-${index}`}
                style={[
                  styles.goal,
                  {
                    backgroundColor: theme.colors.surfaceOverlay,
                    borderColor: plan.current ? theme.colors.accent : 'transparent',
                  },
                ]}
              >
                <View style={styles.goalTop}>
                  <Text style={[styles.goalTitle, { color: theme.colors.inkPrimary }]}>
                    {formatWeight(plan.weightKg)}
                    {plan.date ? L().poids.goals.on(shortWeekLabel(plan.date)) : ''}
                    {plan.current ? L().poids.goals.current : ''}
                  </Text>
                  <Text
                    style={[
                      styles.status,
                      {
                        color:
                          plan.status === 'too-fast'
                            ? theme.colors.warning
                            : plan.status === 'reached' || plan.status === 'realistic'
                              ? theme.colors.successText
                              : theme.colors.inkSecondary,
                      },
                    ]}
                  >
                    {L().poids.goals.status[plan.status]}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={L().poids.goals.removeStep(formatKg(plan.weightKg))}
                    hitSlop={8}
                    onPress={() => setGoals((current) => current.filter((_, i) => i !== index))}
                  >
                    <Text style={[styles.remove, { color: theme.colors.inkSecondary }]}>✕</Text>
                  </Pressable>
                </View>
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{detail(plan)}</Text>
                <View style={styles.kindRow}>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityState={{ checked: isMajor(goals, index) }}
                    accessibilityLabel={L().poids.goals.major}
                    style={[
                      styles.kind,
                      {
                        borderColor: isMajor(goals, index) ? theme.colors.accent : theme.colors.borderHairline,
                        backgroundColor: isMajor(goals, index) ? theme.colors.accent : 'transparent',
                      },
                    ]}
                    onPress={() => change(index, { major: !isMajor(goals, index) })}
                  >
                    <Text
                      style={{
                        color: isMajor(goals, index) ? theme.colors.accentForeground : theme.colors.inkSecondary,
                        fontWeight: '700',
                        fontSize: 13,
                      }}
                    >
                      {isMajor(goals, index) ? L().poids.goals.majorShort : L().poids.goals.minorShort}
                    </Text>
                  </Pressable>
                  {isMajor(goals, index) ? (
                    <TextField
                      accessibilityLabel={L().poids.goals.reward}
                      value={goals[index]?.reward ?? ''}
                      onChangeText={(text) => change(index, { reward: text.slice(0, 120) || null })}
                      placeholder={L().poids.goals.rewardPlaceholder}
                      placeholderTextColor={theme.colors.inkDisabled}
                      style={[
                        styles.reward,
                        { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary },
                      ]}
                    />
                  ) : null}
                </View>
              </View>
            ))
          )}
        </ScrollView>
        {/* Titled and spaced like DateField beside it (Mel, 2026-10-06: the two
            fields sat at different heights, only one had a title). */}
        <View style={styles.addRow}>
          <View style={styles.kgField}>
            <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>{L().poids.goals.weight}</Text>
            <TextField
              accessibilityLabel={L().poids.goals.stepWeight}
              value={kgText}
              onChangeText={setKgText}
              placeholder={weightUnit()}
              placeholderTextColor={theme.colors.inkDisabled}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                {
                  borderColor: theme.colors.borderHairline,
                  borderRadius: theme.rounded.md,
                  color: theme.colors.inkPrimary,
                },
              ]}
            />
          </View>
          <View style={styles.dateField}>
            <DateField
              label={L().poids.goals.date}
              value={date}
              onChange={setDate}
              minimumDate={today}
              placeholder={L().poids.goals.date}
            />
          </View>
        </View>
        <Pressable accessibilityRole="button" disabled={!canAdd} style={styles.link} onPress={add}>
          <Text style={{ color: canAdd ? theme.colors.accentText : theme.colors.inkDisabled }}>
            {L().poids.goals.addStep}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: theme.colors.accent }]}
          onPress={save}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  kind: { minHeight: 36, borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 12, justifyContent: 'center' },
  reward: { flex: 1, minHeight: 36, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, fontSize: 14 },
  backdrop: { flex: 1 },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: '600' },
  list: { maxHeight: 460 },
  final: { borderRadius: 12, padding: 10, gap: 6 },
  finalTitle: { fontSize: 15, fontWeight: '600' },
  cut: { minHeight: 44, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  plan: { gap: 4, marginTop: 4 },
  verdict: { fontSize: 16, fontWeight: '800' },
  planRow: { flexDirection: 'row', justifyContent: 'space-between' },
  planKg: { fontSize: 13, fontWeight: '700' },
  planActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 },
  use: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  listContent: { gap: 8 },
  goal: { borderRadius: 12, borderWidth: 1.5, padding: 10, gap: 4 },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  status: { fontSize: 12, fontWeight: '600' },
  remove: { fontSize: 16, paddingHorizontal: 4 },
  hint: { fontSize: 12 },
  addRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  kgField: { flex: 1, marginBottom: 16 },
  fieldLabel: { fontSize: 13, marginBottom: 4 },
  input: { minHeight: 46, borderWidth: 1, paddingHorizontal: 12, fontSize: 15 },
  dateField: { flex: 1.4 },
  link: { minHeight: 44, justifyContent: 'center' },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '600' },
});
