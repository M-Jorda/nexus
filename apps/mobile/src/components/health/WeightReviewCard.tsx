import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { WeightReview, WeightReviewFinding } from '@nexus/types';
import { useMe, useUpdateNutritionTargets, useUpdatePersonalInfo } from '../../hooks/useUser';
import { useDecideWeightReview, useWeightLogs, useWeightReviews } from '../../hooks/useWeight';
import { todayDateKey } from '../../lib/format';
import { balancingCarbs } from '../../lib/nutrition-summary';
import { addDaysKey } from '../../lib/week';
import { shortWeekLabel } from '../../lib/weight-weeks';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { formatWeight } from '../../lib/units';

const SHOWN_DAYS = 8;
// Mel, 2026-10-10 — « visible après 2 semaines complètes (4 jours de repas
// minimum et au moins 1 pesée, mais plusieurs si possible) ».
const COMPLETE_WEEKS = 2;
const MIN_MEAL_DAYS = 4;
const MIN_WEIGH_INS = 1;

const signedKg = (kg: number) => `${kg > 0 ? '+' : kg < 0 ? '−' : '±'}${formatWeight(Math.abs(kg))}`;

// Mel, 2026-10-06 — the verdict at a glance, the weeks as bars, the AI's
// words folded to two lines: the card was a paragraph nobody wanted to read.
// Its words: L().poids.review.verdict.
const VERDICT: Record<WeightReviewFinding, { tone: 'ok' | 'act' | 'muted' }> = {
  none: { tone: 'ok' },
  metabolism: { tone: 'act' },
  activity: { tone: 'act' },
  logging: { tone: 'act' },
  'not-enough-data': { tone: 'muted' },
};

// Mel, 2026-10-04 — the Sunday review: each week's weight change as the
// calories predicted it vs the scale, the AI's reading, and a proposed
// metabolism Mel applies or not (nothing changes alone).
export function WeightReviewCard() {
  const theme = useTheme();
  const { data: reviews } = useWeightReviews();
  const { data: me } = useMe();
  const decide = useDecideWeightReview();
  const updateInfo = useUpdatePersonalInfo();
  const updateTargets = useUpdateNutritionTargets();
  const { data: logs } = useWeightLogs();
  const [expanded, setExpanded] = useState(false);
  const review: WeightReview | undefined = reviews?.[0];
  if (!review || review.weekEnd < addDaysKey(todayDateKey(), -SHOWN_DAYS)) return null;

  // The last two weeks of the review, each complete: else a line says what
  // is missing instead of a verdict on too little.
  const lastWeeks = Array.from({ length: COMPLETE_WEEKS }, (_, back) => {
    const monday = addDaysKey(review.weekEnd, -6 - 7 * back);
    const sunday = addDaysKey(monday, 6);
    const mealDays = review.weeks.find((week) => week.weekStart === monday)?.loggedDays ?? 0;
    const weighIns = (logs ?? []).filter((log) => log.date >= monday && log.date <= sunday).length;
    return { mealDays, weighIns };
  });
  const complete = lastWeeks.filter((week) => week.mealDays >= MIN_MEAL_DAYS && week.weighIns >= MIN_WEIGH_INS).length;
  if (complete < COMPLETE_WEEKS) {
    return (
      <Text style={[styles.waiting, { color: theme.colors.inkSecondary }]}>
        {L().poids.review.waiting(complete === 0, MIN_MEAL_DAYS)}
      </Text>
    );
  }

  const readable = review.weeks.filter((week) => week.gapKcalPerDay !== null);
  const proposal = review.proposal;

  function apply(): void {
    if (!proposal || !review) return;
    updateInfo.mutate({ bmrKcal: proposal.toKcal });
    // The calorie goal follows: the new metabolism minus the chosen deficit.
    const deficit = me?.personalInfo?.dailyDeficitKcal;
    const targets = me?.nutritionTargets;
    if (targets && deficit != null) {
      const next = { ...targets, calories: proposal.toKcal - deficit };
      updateTargets.mutate({ ...next, carbs: balancingCarbs(next) });
    }
    decide.mutate(
      { id: review.id, decision: 'applied' },
      {
        onError: () => Alert.alert(L().poids.review.title, L().poids.review.appliedOffline),
      },
    );
  }

  const verdict = VERDICT[review.finding];
  const verdictColor =
    verdict.tone === 'ok'
      ? theme.colors.successText
      : verdict.tone === 'act'
        ? theme.colors.accentText
        : theme.colors.inkSecondary;
  const weeks = readable.slice(-4);
  // One scale for every bar of the card.
  const scale = Math.max(0.1, ...weeks.flatMap((week) => [Math.abs(week.predictedKg!), Math.abs(week.observedKg!)]));

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md }]}>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{L().poids.review.eyebrow}</Text>
        <Text style={[styles.week, { color: theme.colors.inkSecondary }]}>
          {L().poids.review.weekOf(shortWeekLabel(addDaysKey(review.weekEnd, -6)))}
        </Text>
      </View>
      <Text style={[styles.verdict, { color: verdictColor }]}>{L().poids.review.verdict[review.finding]}</Text>
      {weeks.length > 0 ? (
        <View style={styles.weeks}>
          <View style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: theme.colors.series3 }]} />
            <Text style={[styles.week, { color: theme.colors.inkSecondary }]}>{L().poids.review.predicted}</Text>
            <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
            <Text style={[styles.week, { color: theme.colors.inkSecondary }]}>{L().poids.review.scale}</Text>
          </View>
          {weeks.map((week) => (
            <View key={week.weekStart} style={styles.weekRow}>
              <Text style={[styles.weekLabel, { color: theme.colors.inkSecondary }]}>
                {shortWeekLabel(week.weekStart)}
              </Text>
              <View style={styles.bars}>
                <Bar kg={week.predictedKg!} scale={scale} color={theme.colors.series3} />
                <Bar kg={week.observedKg!} scale={scale} color={theme.colors.accent} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => setExpanded((value) => !value)}>
        <Text style={[styles.text, { color: theme.colors.inkPrimary }]} numberOfLines={expanded ? undefined : 2}>
          {review.summary}
        </Text>
        <Text style={[styles.more, { color: theme.colors.accentText }]}>
          {expanded ? L().poids.review.fold : L().poids.review.readMore}
        </Text>
      </Pressable>
      {proposal && review.decision === null ? (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            style={[styles.apply, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
            onPress={apply}
          >
            <Text style={{ color: theme.colors.accentForeground, fontWeight: '600' }}>
              {L().poids.review.metabolism(proposal.fromKcal, proposal.toKcal)}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.dismiss}
            onPress={() => decide.mutate({ id: review.id, decision: 'dismissed' })}
          >
            <Text style={{ color: theme.colors.inkSecondary }}>{L().poids.review.ignore}</Text>
          </Pressable>
        </View>
      ) : review.decision ? (
        <Text style={[styles.week, { color: theme.colors.inkDisabled }]}>
          {review.decision === 'applied' ? L().poids.review.applied : L().poids.review.ignored}
        </Text>
      ) : null}
    </View>
  );
}

function Bar({ kg, scale, color }: { kg: number; scale: number; color: string }) {
  const theme = useTheme();
  return (
    <View style={styles.barRow}>
      <View style={[styles.track, { backgroundColor: theme.colors.surfaceRaised }]}>
        <View
          style={[styles.fill, { width: `${Math.max(4, (Math.abs(kg) / scale) * 100)}%`, backgroundColor: color }]}
        />
      </View>
      <Text style={[styles.barValue, { color: theme.colors.inkPrimary }]}>{signedKg(kg)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { marginHorizontal: 16, marginBottom: 12, fontSize: 13, lineHeight: 19 },
  card: { marginHorizontal: 16, padding: 14, gap: 8, marginBottom: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  verdict: { fontSize: 20, fontWeight: '800' },
  text: { fontSize: 13, lineHeight: 19 },
  more: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  weeks: { gap: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  week: { fontSize: 12 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weekLabel: { width: 52, fontSize: 12 },
  bars: { flex: 1, gap: 3 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  barValue: { width: 64, fontSize: 12, fontWeight: '600', textAlign: 'right' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  apply: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  dismiss: { minHeight: 44, justifyContent: 'center' },
});
