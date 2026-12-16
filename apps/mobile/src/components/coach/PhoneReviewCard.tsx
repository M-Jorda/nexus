import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { phoneReview, weeklyReviewHere, type PhoneReview } from '../../ai/coach-here';
import { aiRoute } from '../../ai/ai-route';
import { todayDateKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { L } from '../../i18n';
import { formatNumber } from '../../i18n/format';

// Mel, 2026-10-12 — the coach's review away from the PC: this week's, by
// Gemini from the phone's numbers (ai/coach-here.ts) — written by itself on
// Sunday, on demand another day.
export function PhoneReviewCard() {
  const theme = useTheme();
  const [kept, setKept] = useState<PhoneReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: me } = useMe();
  const updateInfo = useUpdatePersonalInfo();

  async function write(): Promise<void> {
    if ((await aiRoute()) !== 'gemini') {
      setError(L().coach.noGemini);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setKept(await weeklyReviewHere());
    } catch {
      setError(L().coach.reviewFailed);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void phoneReview().then((found) => {
      setKept(found);
      const sunday = new Date(`${todayDateKey()}T00:00:00Z`).getUTCDay() === 0;
      if (!found && sunday) void write();
    });
    // Once, on open.
  }, []);

  const ink = { color: theme.colors.inkPrimary };
  const section = (label: string) => (
    <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{label}</Text>
  );
  if (kept) {
    const { review } = kept;
    // Mel, 2026-10-12 — Eau: the step goal follows the week, one tap to apply (as the PC's review).
    const adjust = kept.adjust?.stepsGoal ?? null;
    const applied = adjust !== null && (me?.personalInfo?.stepsGoal ?? 10_000) === adjust.to;
    return (
      <View
        style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
      >
        <Text style={[styles.title, ink]}>{review.title}</Text>
        {section(L().coach.wins)}
        {review.wins.map((win) => (
          <Text key={win} style={[styles.body, ink]}>
            · {win}
          </Text>
        ))}
        {section(L().coach.improve)}
        <Text style={[styles.body, ink]}>{review.improve}</Text>
        {section(L().coach.tip)}
        <Text style={[styles.body, ink]}>{review.tip}</Text>
        <Text style={[styles.motivation, { color: theme.colors.accentText }]}>{review.motivation}</Text>
        {adjust ? (
          <View style={[styles.adjust, { borderTopColor: theme.colors.borderHairline }]}>
            {section(L().coach.adjust)}
            <Text style={[styles.body, ink]}>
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
                onPress={() => updateInfo.mutate({ stepsGoal: adjust.to })}
              >
                <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().coach.apply}</Text>
              </Pressable>
            )}
          </View>
        ) : null}
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().coach.byPhone}</Text>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={[styles.button, { backgroundColor: theme.colors.accent }, busy && styles.busy]}
        onPress={() => void write()}
      >
        {busy ? <ActivityIndicator color={theme.colors.accentForeground} /> : null}
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
          {busy ? L().coach.reading : L().coach.writeReview}
        </Text>
      </Pressable>
      {error ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 6 },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  motivation: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  hint: { fontSize: 12, marginTop: 8 },
  empty: { gap: 8 },
  button: {
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  busy: { opacity: 0.7 },
  adjust: { borderTopWidth: 1, marginTop: 12, gap: 6 },
  apply: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});
