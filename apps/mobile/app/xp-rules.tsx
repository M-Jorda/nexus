import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import {
  QUIZ_PASS_RATIO,
  XP_DAILY_CAP_PER_RING,
  questRulesListing,
  streakRulesListing,
  yesterdayRulesListing,
  xpRulesListing,
} from '@nexus/types';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Story 31.2 — "Comment gagner de l'XP": every number comes from
// xpRulesListing() (packages/types/src/xp-rules.ts), never typed here.
export default function XpRulesScreen() {
  const theme = useTheme();
  const t = L().voyageur;
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  const streak = streakRulesListing();
  const sr = t.streakRules;
  const streakLines = [
    sr.day(streak.dayMinXp),
    sr.bonus(streak.bonusPerDay, streak.bonusMax),
    sr.broken(streak.brokenShownDays),
    sr.rebirth(streak.rebirth.windowHours, streak.rebirth.actions, streak.rebirth.rings, streak.rebirth.cooldownDays),
    sr.rest(streak.restDaysPerMonth),
    sr.planned,
    sr.regular(streak.regularWeekDays),
    sr.noVolume,
  ];

  const quest = questRulesListing();
  const questLines = [
    t.questRules.goals(quest.maxGoals, quest.paceWeeks, quest.paceGrowthPct),
    t.questRules.bonus(quest.bonusPerGoal, quest.maxBonus),
    t.questRules.free,
  ];

  const yesterday = yesterdayRulesListing();
  const yesterdayLines = [t.yesterdayRules.body(yesterday.bonus, yesterday.minYesterday), t.yesterdayRules.free];

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t.rules.title }} />
      <View style={card}>
        <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{t.rules.intro}</Text>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.rules.health}</Text>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{t.rules.cap(XP_DAILY_CAP_PER_RING)}</Text>
      </View>
      <View style={styles.group}>
        <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.streakRules.title}</Text>
        <View style={card}>
          {streakLines.map((line) => (
            <Text key={line} style={[styles.meta, { color: theme.colors.inkPrimary }]}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.questRules.title}</Text>
        <View style={card}>
          {questLines.map((line) => (
            <Text key={line} style={[styles.meta, { color: theme.colors.inkPrimary }]}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.yesterdayRules.title}</Text>
        <View style={card}>
          {yesterdayLines.map((line) => (
            <Text key={line} style={[styles.meta, { color: theme.colors.inkPrimary }]}>
              {line}
            </Text>
          ))}
        </View>
      </View>
      {xpRulesListing().map((group) => (
        <View key={group.ring} style={styles.group}>
          <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{t.rings[group.ring]}</Text>
          <View style={card}>
            {group.rows.map((row) => {
              const note =
                row.source === 'quiz'
                  ? t.rules.quizNote(Math.round(QUIZ_PASS_RATIO * 100))
                  : (t.rules.notes as Record<string, string>)[row.source];
              return (
                <View key={row.source} style={styles.row}>
                  <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
                    {t.sources[row.source]} · {t.rules.base(row.base)}
                  </Text>
                  {row.tiers.length > 1 || row.tiers[0]?.proof !== 'declared' ? (
                    <Text style={[styles.meta, { color: theme.colors.accentText }]}>
                      {row.tiers.map((tier) => t.rules.tier(t.proofs[tier.proof], tier.amount)).join(' · ')}
                    </Text>
                  ) : null}
                  {row.limit ? (
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {t.rules.limit[row.limit.per](row.limit.max)}
                    </Text>
                  ) : null}
                  {note ? <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{note}</Text> : null}
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  group: { gap: 6 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 10 },
  section: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 6 },
  row: { gap: 2 },
  body: { fontSize: 15 },
  meta: { fontSize: 13 },
});
