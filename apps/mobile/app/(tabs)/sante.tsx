import { BodyCompositionCard } from '../../src/components/health/BodyCompositionCard';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useRouter } from 'expo-router';
import { targetsOn, type MealEntry, type WeightLog } from '@nexus/types';
import { useNutritionLog, useNutritionSummary } from '../../src/hooks/useNutrition';
import { WeekStrip } from '../../src/components/nutrition/WeekStrip';
import { addDaysKey, mondayOfKey } from '../../src/lib/week';
import { useEnergyEstimate, useGoalPlans, useWeightLogs, useWeightPhotos } from '../../src/hooks/useWeight';
import { useMe } from '../../src/hooks/useUser';
import { useUiStore } from '../../src/store/ui.store';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { ManualEntryForm } from '../../src/components/nutrition/ManualEntryForm';
import { MealEntryEditModal } from '../../src/components/nutrition/MealEntryEditModal';
import { WeightChart } from '../../src/components/health/WeightChart';
import { dailyWeighIns, shortWeekLabel, waistSummary, weekComparison, weightPace } from '../../src/lib/weight-weeks';
import { WeightGoalsSheet } from '../../src/components/health/WeightGoalsSheet';
import { WeightReviewCard } from '../../src/components/health/WeightReviewCard';
import { restingKcal } from '../../src/lib/weight-goals';
import { EnergyCard } from '../../src/components/health/EnergyCard';
import { WeighInsList } from '../../src/components/health/WeighInsList';
import { WeighInForm } from '../../src/components/health/WeighInForm';
import { NutritionSummary } from '../../src/components/nutrition/NutritionSummary';
import { IntakeCompleteness } from '../../src/components/nutrition/IntakeCompleteness';
import { NutritionTargetsSheet } from '../../src/components/nutrition/NutritionTargetsSheet';
import { WeightLogEditModal } from '../../src/components/health/WeightLogEditModal';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { ArrangeableStack } from '../../src/components/ui/ArrangeableStack';
import { POIDS_BLOCKS, type PoidsBlock } from '../../src/lib/poids-layout';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { useSubTab } from '../../src/hooks/useSubTab';
import { RecipesQuickSection } from '../../src/components/nutrition/RecipesQuickSection';
import { RecentMealsSection } from '../../src/components/nutrition/RecentMealsSection';
import { formatQuantity, formatNumber, shortDayLabel } from '../../src/lib/display';
import { todayEnergyDay } from '../../src/lib/energy-days';
import { mealTypeLabel, MEAL_TYPE_ORDER } from '../../src/lib/nutrition';
import { formatCm, formatKg, todayDateKey } from '../../src/lib/format';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const TABS = ['apercu', 'journal', 'poids'] as const;
const OPTIONS = () =>
  [
    { value: 'apercu', label: L().poids.tab.overview },
    { value: 'journal', label: L().poids.tab.journal },
    { value: 'poids', label: L().poids.tab.weight },
  ] as const;

// Santé space (Story 15.2, DL-V2-18): Aperçu · Journal · Poids (Mel,
// 2026-09-29: the day's calories and macros apart from adding food). The day
// browsed is shared by Aperçu and Journal. Workouts moved to the Sport space.
export default function SanteScreen() {
  const theme = useTheme();
  const [segment, setSegment] = useSubTab(TABS, 'apercu');
  // Mel, 2026-09-26: browse the days of the week (MyFitnessPal-like).
  const [date, setDate] = useState(todayDateKey());

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader title={L().poids.tab.title} />
      <SegmentedControl options={OPTIONS()} value={segment} onChange={setSegment} />
      {segment === 'apercu' ? (
        <ApercuSegment date={date} onSelectDate={setDate} />
      ) : segment === 'journal' ? (
        <JournalSegment date={date} onSelectDate={setDate} />
      ) : (
        <PoidsSegment />
      )}
    </View>
  );
}

// The day's calories and macros against the goal, and the week.
function ApercuSegment({ date, onSelectDate }: { date: string; onSelectDate: (date: string) => void }) {
  const theme = useTheme();
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const today = todayDateKey();
  const isOnline = pcBaseUrl !== null;
  const weekStart = mondayOfKey(date);
  const { data: weekDays } = useNutritionSummary(weekStart, addDaysKey(weekStart, 6), { enabled: isOnline });
  const { data: log, isLoading, refetch, isRefetching } = useNutritionLog(date);
  // MyFitnessPal-style summary: targets from the account, exercise from the
  // day's energy estimate (watch / workouts).
  const { data: me } = useMe();
  // Computed on the phone (Story 27.1): shown away from the PC too.
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  const [targetsOpen, setTargetsOpen] = useState(false);
  const goal = useGoalPlans();
  const todayEnergy = todayEnergyDay(estimate, date);
  // The goal is the resting expenditure — the day's activity is added on top
  // by the budget (goal + exercise), so proposing the whole day's expenditure
  // counted the activity twice. Scaled by the weigh-in calibration once learned.
  const suggestion = todayEnergy
    ? {
        restingKcal: todayEnergy.bmrKcal * (estimate?.calibration?.factor ?? 1),
        weightKg: todayEnergy.estimatedWeightKg,
      }
    : null;

  if (isLoading) {
    return (
      <View style={styles.container}>
        {[1, 2, 3].map((n) => (
          <SkeletonRow key={n} />
        ))}
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <ArrangeableStack
        storageKey="sante.apercu"
        cards={[
          {
            id: 'week',
            name: L().poids.tab.week,
            node: (
              <>
                <WeekStrip
                  selected={date}
                  today={today}
                  days={weekDays}
                  targetCalories={(key) => targetsOn(me, key)?.calories ?? null}
                  restingKcal={restingKcal(me?.personalInfo, todayEnergy?.bmrKcal, estimate?.calibration?.factor)}
                  activity={Object.fromEntries((estimate?.days ?? []).map((day) => [day.date, day.activityKcal]))}
                  onSelect={onSelectDate}
                />
                {date !== today ? (
                  <View style={styles.dayRow}>
                    <Text style={[styles.dayTitle, { color: theme.colors.inkPrimary }]}>{shortDayLabel(date)}</Text>
                    <Pressable accessibilityRole="button" style={styles.todayLink} onPress={() => onSelectDate(today)}>
                      <Text style={[styles.retryLink, { color: theme.colors.accentText }]}>
                        {L().poids.tab.backToday}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ),
          },
          {
            id: 'summary',
            name: L().poids.tab.daySummary,
            node: (
              <NutritionSummary
                totals={log?.totals ?? { calories: 0, protein: 0, carbs: 0, fat: 0 }}
                // Mel, 2026-12-03: the goal of the day shown, not today's.
                targets={targetsOn(me, date)}
                exerciseKcal={todayEnergy?.activityKcal ?? 0}
                exerciseSource={todayEnergy?.activitySource ?? null}
                restingKcal={restingKcal(me?.personalInfo, todayEnergy?.bmrKcal, estimate?.calibration?.factor)}
                onEditTargets={() => setTargetsOpen(true)}
              />
            ),
          },
        ]}
      />
      <NutritionTargetsSheet
        open={targetsOpen}
        current={me?.nutritionTargets ?? null}
        suggestion={suggestion}
        info={me?.personalInfo ?? null}
        goalDeficit={
          goal.current && goal.current.days > 0
            ? {
                kcal: goal.current.deficitKcal,
                label: L().poids.tab.stepLabel(formatKg(goal.current.weightKg), shortWeekLabel(goal.current.date)),
              }
            : null
        }
        onClose={() => setTargetsOpen(false)}
      />
    </KeyboardAwareScrollView>
  );
}

// The day's meals: adding food, recipes, editing an entry.
function JournalSegment({ date, onSelectDate }: { date: string; onSelectDate: (date: string) => void }) {
  const theme = useTheme();
  const router = useRouter();
  const pcBaseUrl = useUiStore((state) => state.pcBaseUrl);
  const today = todayDateKey();
  const isOnline = pcBaseUrl !== null;
  // Not gated on `isOnline` (unlike before Epic 10) — useNutritionLog now
  // always returns at least the locally pending entries for today, falling
  // back gracefully with no error when unreachable. Disabling the query
  // entirely here would hide those same offline-created entries from their
  // own list, defeating Story 10.6's offline meal-entry support (this was
  // the literal gap deferred-work.md's Epic 6 entry called out to revisit
  // once Epic 10 landed).
  const { data: log, isLoading, isError, refetch, isRefetching } = useNutritionLog(date);
  const [editingEntry, setEditingEntry] = useState<MealEntry | undefined>(undefined);
  // Two distinct concerns that must not share a message: no PC configured
  // at all (Story 6.6 AC5 — the *ingredient search* is genuinely
  // unreachable, manual entry is the intended path; the log itself still
  // loads from WatermelonDB) vs. a configured PC whose request failed
  // (transient server error, expired token, etc. — a "retry" action is the
  // right affordance here, not a claim about the ingredient database).
  const isUnconfigured = !isOnline;
  const isFetchError = isOnline && isError;

  const groups = MEAL_TYPE_ORDER.map((type) => {
    const entries = (log?.entries ?? []).filter((entry) => entry.mealType === type);
    const totalCalories = entries.reduce((sum, entry) => sum + entry.calories, 0);
    return { type, label: mealTypeLabel(type), entries, totalCalories };
  });

  if (isLoading) {
    return (
      <View style={styles.container}>
        {[1, 2, 3].map((n) => (
          <SkeletonRow key={n} />
        ))}
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <View style={styles.dayNav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().poids.tab.previousDay}
          hitSlop={8}
          style={styles.dayArrow}
          onPress={() => onSelectDate(addDaysKey(date, -1))}
        >
          <Text style={[styles.dayArrowText, { color: theme.colors.accentText }]}>‹</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().poids.tab.backToday}
          onPress={() => onSelectDate(today)}
        >
          <Text style={[styles.dayTitle, { color: theme.colors.inkPrimary }]}>
            {date === today ? L().poids.tab.today : shortDayLabel(date)}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().poids.tab.nextDay}
          hitSlop={8}
          disabled={date >= today}
          style={[styles.dayArrow, date >= today && styles.newButtonDisabled]}
          onPress={() => onSelectDate(addDaysKey(date, 1))}
        >
          <Text style={[styles.dayArrowText, { color: theme.colors.accentText }]}>›</Text>
        </Pressable>
      </View>
      <IntakeCompleteness date={date} />

      {isFetchError ? (
        <View
          style={[
            styles.offlineBanner,
            {
              backgroundColor: theme.colors.warningSurface,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.rounded.md,
            },
          ]}
        >
          <Text style={[styles.offlineBannerText, { color: theme.colors.warningText }]}>
            {L().poids.tab.journalFailed}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => refetch()}>
            <Text style={[styles.retryLink, { color: theme.colors.accentText }]}>{L().common.retry}</Text>
          </Pressable>
        </View>
      ) : null}

      <ArrangeableStack
        storageKey="sante.journal"
        cards={[
          {
            id: 'add',
            name: L().poids.tab.addMeal,
            node: (
              <>
                <View style={styles.buttonRow}>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.rowButton, { backgroundColor: theme.colors.accent }]}
                    onPress={() => router.push({ pathname: '/nutrition/ingredient-search', params: { date } })}
                  >
                    <Text style={[styles.rowButtonText, { color: theme.colors.accentForeground }]}>
                      {L().poids.tab.addMeal}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.rowButton, { borderWidth: 1, borderColor: theme.colors.borderHairline }]}
                    onPress={() => router.push('/nutrition/recipes')}
                  >
                    <Text style={[styles.rowButtonText, { color: theme.colors.inkPrimary }]}>
                      {L().poids.tab.recipes}
                    </Text>
                  </Pressable>
                </View>

                {isUnconfigured ? (
                  <>
                    <View
                      style={[
                        styles.offlineBanner,
                        {
                          backgroundColor: theme.colors.warningSurface,
                          borderColor: theme.colors.warningBorder,
                          borderRadius: theme.rounded.md,
                        },
                      ]}
                    >
                      <Text style={[styles.offlineBannerText, { color: theme.colors.warningText }]}>
                        {L().poids.tab.offlineFoods}
                      </Text>
                    </View>
                    <ManualEntryForm date={date} onAdded={() => refetch()} />
                  </>
                ) : null}
              </>
            ),
          },
          {
            id: 'meals',
            name: L().poids.tab.meals,
            node: (
              <>
                {groups.map((group) => (
                  <View key={group.type} style={[styles.meal, { borderBottomColor: theme.colors.borderHairline }]}>
                    <View style={styles.groupHeader}>
                      <Text style={[styles.mealTitle, { color: theme.colors.inkPrimary }]}>{group.label}</Text>
                      <View style={styles.groupRight}>
                        <Text style={[styles.groupTotal, { color: theme.colors.inkSecondary }]}>
                          {formatNumber(group.totalCalories)} kcal
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={L().repas.recent.addTo(group.label)}
                          hitSlop={{ left: 13, right: 13, top: 13, bottom: 4 }}
                          style={[styles.groupAdd, { borderColor: theme.colors.accent }]}
                          onPress={() =>
                            router.push({
                              pathname: '/nutrition/ingredient-search',
                              params: { mealType: group.type, date },
                            })
                          }
                        >
                          <Text style={[styles.groupAddText, { color: theme.colors.accentText }]}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                    {group.entries.length === 0 ? (
                      <Text style={[styles.foodLine, { color: theme.colors.inkSecondary }]}>—</Text>
                    ) : (
                      group.entries.map((entry) => (
                        <Pressable
                          key={entry.id}
                          accessibilityRole="button"
                          accessibilityLabel={`${entry.estimated ? L().poids.tab.estimated : ''}${L().poids.tab.entryLabel(entry.food, formatQuantity(entry.quantity, entry.unit), formatNumber(entry.calories))}`}
                          hitSlop={4}
                          style={styles.foodRow}
                          onPress={() => setEditingEntry(entry)}
                        >
                          <Text style={[styles.foodLine, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                            {/* Mel, 2026-10-05: « ≈ » — estimated from a photo. */}
                            {/* Mel, 2026-11-30: when it was eaten. */}
                            {entry.time ? `${entry.time} · ` : ''}
                            {entry.estimated ? '≈ ' : ''}
                            {entry.food} · {formatQuantity(entry.quantity, entry.unit)} · {formatNumber(entry.calories)}{' '}
                            kcal
                          </Text>
                        </Pressable>
                      ))
                    )}
                  </View>
                ))}
              </>
            ),
          },
          // Mel, 2026-10-17: a food or a dish of the days before, again.
          { id: 'recent', name: L().poids.tab.recent, node: <RecentMealsSection date={date} /> },
          {
            id: 'recipes',
            name: L().poids.tab.quickRecipes,
            node: <RecipesQuickSection onAdded={() => void refetch()} />,
          },
        ]}
      />
      <MealEntryEditModal
        open={editingEntry !== undefined}
        entry={editingEntry}
        onClose={() => setEditingEntry(undefined)}
      />
    </KeyboardAwareScrollView>
  );
}

// Reverse-chronological — most recent weigh-in first, matching how the other
// tabs (nutrition entries, notes) list newest-first.
function PoidsSegment() {
  const theme = useTheme();
  const router = useRouter();
  const { data: logs, isLoading, isError, refetch, isRefetching } = useWeightLogs();
  const { data: profile } = useMe();
  const { data: photos } = useWeightPhotos();
  const [editingLog, setEditingLog] = useState<WeightLog | undefined>(undefined);
  const [goalsOpen, setGoalsOpen] = useState(false);
  // Mel, 2026-10-04: the chart and "à ce rythme" aim at the current
  // milestone (else the single goal).
  const goal = useGoalPlans();
  const targetWeightKg = goal.current?.weightKg ?? profile?.personalInfo?.targetWeightKg ?? null;
  // Computed on the phone since Story 27.1: shown away from the PC too (Mel,
  // 2026-10-04 — it was still waiting for the PC here).
  const { data: estimate } = useEnergyEstimate({ enabled: true });
  // From the last weigh-in (its fitted weight) through the projected days.
  const estimateDays = estimate?.days ?? [];
  const lastWeighIn = estimateDays.map((day) => day.measuredWeightKg !== null).lastIndexOf(true);
  const projection =
    lastWeighIn >= 0 && lastWeighIn < estimateDays.length - 1
      ? estimateDays.slice(lastWeighIn).map((day) => ({ date: day.date, weightKg: day.estimatedWeightKg }))
      : [];

  if (isLoading) {
    return (
      <View style={styles.container}>
        <SkeletonRow />
      </View>
    );
  }

  const sorted = [...(logs ?? [])].reverse();
  // The day's last weigh-in counts; the ones before it are greyed.
  const counted = new Set(dailyWeighIns(logs ?? []).map((log) => log.id));
  const week = weekComparison(dailyWeighIns(logs ?? []), todayDateKey());
  const photoLogIds = new Set((photos ?? []).map((photo) => photo.weightLogId).filter((id) => id !== null));
  const waistTrend = waistSummary(logs ?? [], todayDateKey());
  const hasAverages = week.thisWeek !== null || week.lastWeek !== null || waistTrend !== null;

  // Each block by its id; null when it has nothing to show.
  const blocks: Record<PoidsBlock, ReactNode> = {
    composition: <BodyCompositionCard />,
    goal: (
      <Pressable
        accessibilityRole="button"
        style={[styles.targetRow, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}
        onPress={() => setGoalsOpen(true)}
      >
        <Text style={[styles.targetRowText, { color: theme.colors.inkPrimary }]}>
          {goal.current
            ? L().poids.tab.step(
                formatKg(goal.current.weightKg),
                goal.current.date ? shortWeekLabel(goal.current.date) : null,
                goal.goals.length,
              )
            : targetWeightKg != null
              ? L().poids.tab.goal(formatKg(targetWeightKg))
              : L().poids.tab.noGoal}
        </Text>
        <Text style={[styles.targetRowLink, { color: theme.colors.accentText }]}>{L().poids.tab.edit}</Text>
      </Pressable>
    ),
    chart: (
      <View
        style={[
          styles.chartCard,
          { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
        ]}
      >
        <WeightChart logs={logs ?? []} targetWeightKg={targetWeightKg} projection={projection} />
      </View>
    ),
    weighin: <WeighInForm lastKg={sorted[0]?.weightKg ?? null} />,
    energy: estimate ? (
      <EnergyCard estimate={estimate} targetCalories={profile?.nutritionTargets?.calories ?? null} />
    ) : null,
    averages: hasAverages ? (
      <>
        {week.thisWeek !== null || week.lastWeek !== null ? (
          <Text style={[styles.weekLine, { color: theme.colors.inkPrimary }]}>
            {week.thisWeek !== null
              ? L().poids.tab.thisWeek(formatKg(week.thisWeek))
              : L().poids.tab.lastWeekOnly(formatKg(week.lastWeek!))}
            {week.delta !== null
              ? L().poids.tab.vsLastWeek(
                  `${week.delta > 0 ? '+' : week.delta < 0 ? '−' : '±'}${formatKg(Math.abs(week.delta))}`,
                )
              : ''}
          </Text>
        ) : null}

        {waistTrend ? (
          <Text style={[styles.weekLine, { color: theme.colors.inkPrimary }]}>
            {L().poids.tab.waist(formatCm(waistTrend.lastCm))}
            {waistTrend.deltaCm !== null
              ? L().poids.tab.waistDelta(
                  `${waistTrend.deltaCm > 0 ? '+' : waistTrend.deltaCm < 0 ? '−' : '±'}${formatCm(Math.abs(waistTrend.deltaCm))}`,
                )
              : ''}
          </Text>
        ) : null}
      </>
    ) : null,
    history: (
      <>
        <Pressable accessibilityRole="button" style={styles.photosLink} onPress={() => router.push('/health/photos')}>
          <Text style={{ color: theme.colors.accentText }}>{L().poids.tab.photos(photos?.length ?? 0)}</Text>
        </Pressable>
        <WeighInsList logs={sorted} counted={counted} photoLogIds={photoLogIds} onPress={setEditingLog} />
      </>
    ),
  };

  const modals = (
    <>
      <WeightLogEditModal open={editingLog !== undefined} log={editingLog} onClose={() => setEditingLog(undefined)} />
      <WeightGoalsSheet
        open={goalsOpen}
        goals={goal.goals.filter((item) => item.date !== '')}
        currentKg={goal.currentKg}
        firstKg={dailyWeighIns(logs ?? [])[0]?.weightKg ?? null}
        paceKgPerWeek={weightPace(dailyWeighIns(logs ?? []), todayDateKey(), null)?.kgPerWeek ?? null}
        onClose={() => setGoalsOpen(false)}
      />
    </>
  );

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      {isError ? (
        <View
          style={[
            styles.offlineBanner,
            {
              backgroundColor: theme.colors.warningSurface,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.rounded.md,
            },
          ]}
        >
          <Text style={[styles.offlineBannerText, { color: theme.colors.warningText }]}>
            {L().poids.tab.historyFailed}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => refetch()}>
            <Text style={[styles.retryLink, { color: theme.colors.accentText }]}>{L().common.retry}</Text>
          </Pressable>
        </View>
      ) : null}

      <WeightReviewCard />

      {/* Mel, 2026-10-11: foldable, in Mel's order. */}
      <ArrangeableStack
        storageKey="sante.poids"
        foldable
        cards={POIDS_BLOCKS.map((block) => ({
          id: block.id,
          name: L().poids.blocks[block.id],
          node: blocks[block.id],
        }))}
      />

      {modals}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  photosLink: {
    marginHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    marginBottom: 8,
  },
  weekLine: {
    marginHorizontal: 16,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  dayNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
  },
  dayArrow: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayArrowText: {
    fontSize: 26,
    fontWeight: '600',
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dayTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  todayLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  groupRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  groupAdd: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupAddText: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 17,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  // key-screens-1: "Ajouter un repas" (primary) and "Recettes" (secondary)
  // side by side at equal width.
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  rowButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  // DESIGN.md → Meal row: bold name, kcal + "+" right, food lines muted,
  // "—" when empty, hairline under each meal.
  meal: {
    marginHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  mealTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  foodRow: {
    minHeight: 40,
    justifyContent: 'center',
  },
  foodLine: {
    fontSize: 12,
  },
  chartCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  bold: {
    fontWeight: '700',
  },
  newButtonDisabled: {
    opacity: 0.4,
  },
  offlineBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderWidth: 1,
    gap: 4,
  },
  retryLink: {
    fontSize: 13,
    fontWeight: '500',
  },
  offlineBannerText: {
    fontSize: 13,
  },
  group: {
    marginBottom: 20,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  groupTotal: {
    fontSize: 13,
  },
  emptyGroupText: {
    fontSize: 13,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  entryName: {
    fontSize: 15,
  },
  entryMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  targetRowText: {
    fontSize: 14,
  },
  targetRowLink: {
    fontSize: 13,
    fontWeight: '500',
  },
});
