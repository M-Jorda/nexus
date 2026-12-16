import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { MemoireOffline } from '../src/components/memoire/MemoireBits';
import { MilestoneNewsCard } from '../src/components/coach/MilestoneNewsCard';
import { PhoneReviewCard } from '../src/components/coach/PhoneReviewCard';
import { PhoneAlerts } from '../src/components/coach/PhoneAlerts';
import { useEffect } from 'react';
import { sendPhoneAlerts } from '../src/ai/coach-alerts-here';
import { useQueryClient } from '@tanstack/react-query';
import { useCoach, useDismissCoachAlert } from '../src/hooks/useMemoire';
import { useMe, useUpdatePersonalInfo } from '../src/hooks/useUser';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';
import { formatNumber } from '../src/i18n/format';

// Epic 20 — the coach: this week's review in full, then the active alerts.
// Mel, 2026-10-10: the weight milestones' news first.
// Opened from the Sunday notification, an alert notification or Accueil.
export default function CoachScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: coach, isLoading, isError } = useCoach();
  const dismiss = useDismissCoachAlert();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const updateInfo = useUpdatePersonalInfo();

  // Mel, 2026-10-12: the PC there — the alerts the phone raised without it go
  // to it first (kept under their ids, never raised twice), then its list.
  useEffect(() => {
    if (!coach) return;
    void sendPhoneAlerts().then(() => queryClient.invalidateQueries({ queryKey: ['memoire', 'coach'] }));
    // Once the PC's coach is in.
  }, [Boolean(coach)]);

  if (isLoading) return null;
  // The weight milestones are read on the phone: shown without the PC too.
  if (!coach)
    return isError ? (
      <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: L().coach.title }} />
        <MilestoneNewsCard />
        {/* Mel, 2026-10-12: the week's review by Gemini, the PC away. */}
        <PhoneReviewCard />
        <PhoneAlerts />
        <MemoireOffline />
      </ScrollView>
    ) : null;
  const { review, alerts } = coach;
  // Epic 22 (Eau): the goal follows the practice — one tap to apply.
  const adjust = review?.adjust?.stepsGoal ?? null;
  const applied = adjust !== null && (me?.personalInfo?.stepsGoal ?? 10_000) === adjust.to;

  const section = (label: string) => (
    <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{label}</Text>
  );

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: L().coach.title }} />
      <MilestoneNewsCard />
      {review ? (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
          ]}
        >
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{review.title}</Text>
          {section(L().coach.wins)}
          {review.wins.map((win) => (
            <Text key={win} style={[styles.body, { color: theme.colors.inkPrimary }]}>
              · {win}
            </Text>
          ))}
          {section(L().coach.improve)}
          <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{review.improve}</Text>
          {section(L().coach.tip)}
          <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{review.tip}</Text>
          <Text style={[styles.motivation, { color: theme.colors.accentText }]}>{review.motivation}</Text>
          {adjust ? (
            <View style={[styles.adjust, { borderTopColor: theme.colors.borderHairline }]}>
              {section(L().coach.adjust)}
              <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                {L().coach.stepsGoal(
                  formatNumber(adjust.from, 0),
                  formatNumber(adjust.to, 0),
                  formatNumber(adjust.average, 0),
                )}
              </Text>
              {applied ? (
                <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{L().coach.applied}</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={L().coach.applyLabel(formatNumber(adjust.to, 0))}
                  disabled={updateInfo.isPending && !updateInfo.isPaused}
                  style={[styles.apply, { backgroundColor: theme.colors.accent }]}
                  onPress={() =>
                    updateInfo.mutate(
                      { stepsGoal: adjust.to },
                      { onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['memoire', 'practice'] }) },
                    )
                  }
                >
                  <Text style={[styles.applyText, { color: theme.colors.accentForeground }]}>{L().coach.apply}</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{L().coach.firstReview}</Text>
      )}

      {section(L().coach.alerts)}
      {alerts.length === 0 ? (
        <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{L().coach.nothing}</Text>
      ) : (
        alerts.map((alert) => (
          <View key={alert.id} style={[styles.alert, { borderBottomColor: theme.colors.borderHairline }]}>
            <Pressable
              style={styles.flex}
              disabled={!alert.sourceNoteId && alert.kind !== 'battle'}
              onPress={() =>
                alert.kind === 'battle'
                  ? router.push('/battle')
                  : alert.sourceNoteId && router.push(`/notes/${alert.sourceNoteId}`)
              }
            >
              <Text style={[styles.alertTitle, { color: theme.colors.inkPrimary }]}>{alert.title}</Text>
              <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{alert.body}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().coach.dismiss(alert.title)}
              style={styles.ok}
              onPress={() => dismiss.mutate(alert.id)}
            >
              <Text style={[styles.okText, { color: theme.colors.accentText }]}>{L().common.ok}</Text>
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 6 },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  motivation: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1 },
  flex: { flex: 1 },
  alertTitle: { fontSize: 15, fontWeight: '600' },
  ok: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  okText: { fontSize: 15, fontWeight: '700' },
  adjust: { borderTopWidth: 1, marginTop: 12, gap: 6 },
  apply: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  applyText: { fontSize: 15, fontWeight: '700' },
});
