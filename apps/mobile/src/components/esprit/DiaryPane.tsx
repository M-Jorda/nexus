import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MOOD_EMOJIS } from '@nexus/types';
import { localJournalTheme } from '../../lib/journal-theme';
import { journalApi, type WeekSummary } from '../../api/journal.api';
import { routed } from '../../ai/ai-route';
import { phoneWeeks, rememberProfile, rewritePhoneWeeks, summaryHere } from '../../ai/journal-here';
import { todayDateKey } from '../../lib/format';
import { journalDayLabel } from '../../lib/journal-format';
import { addDaysKey, mondayOfKey } from '../../lib/week';
import { listJournalEntries } from '../../offline/journal-repo';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

function WeekCard({ weekStart, summary }: { weekStart: string; summary: WeekSummary }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const line = (label: string, value: string) =>
    value ? (
      <Text style={[styles.text, { color: theme.colors.inkPrimary }]}>
        <Text style={{ fontWeight: '700' }}>{label} </Text>
        {value}
      </Text>
    ) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)}
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.label, { color: theme.colors.accentText }]}>
        {L().notes.diary.weekOf(journalDayLabel(weekStart).toUpperCase())}
      </Text>
      {line(L().notes.diary.mood, summary.mood)}
      {open ? (
        <>
          {summary.themes.length ? line(L().notes.diary.themes, summary.themes.join(' · ')) : null}
          {summary.highlights.length ? line(L().notes.diary.highlights, summary.highlights.join(' · ')) : null}
          {line(L().notes.diary.plans, summary.plans)}
          {line(L().notes.diary.remark, summary.remark)}
          {line(L().notes.diary.next, summary.next)}
        </>
      ) : (
        <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>{L().notes.diary.seeAll}</Text>
      )}
    </Pressable>
  );
}

// Mel, 2026-10-06 — Esprit's journal: today's page (its theme), the Sunday
// summary (Claude on the PC, else Gemini here: Mel, 2026-10-12), what the AI
// knows of Mel, and the pages. No
// reminder (Mel's wish): the examen's end and this pane lead here.
export function DiaryPane() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const today = todayDateKey();
  const { data: pages = [] } = useQuery({ queryKey: ['journal', 'list'], queryFn: listJournalEntries });
  // Mel, 2026-10-12: the PC's summaries, and those Gemini wrote here while
  // it was away — Claude writes those again once it answers.
  const { data: read } = useQuery({
    queryKey: ['journal', 'weeks'],
    queryFn: async () => {
      const server = await journalApi.weeks().catch(() => null);
      const phone = await phoneWeeks();
      // The fiche kept here too, for Gemini away from the PC.
      if (server)
        void journalApi.profile().then(
          (profile) => rememberProfile(profile?.content ?? null),
          () => undefined,
        );
      if (server && Object.keys(phone).length > 0) {
        void rewritePhoneWeeks(journalApi.summarize).then((rewritten) => {
          if (rewritten > 0) void queryClient.invalidateQueries({ queryKey: ['journal', 'weeks'] });
        });
      }
      const known = new Set((server ?? []).map((week) => week.weekStart));
      const here = Object.entries(phone)
        .filter(([weekStart]) => !known.has(weekStart))
        .map(([weekStart, summary]) => ({ weekStart, summary }));
      return {
        weeks: [...(server ?? []), ...here].sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
        away: server === null,
      };
    },
    retry: false,
  });
  const weeks = read?.weeks;
  const weeksAway = read?.away ?? false;
  const todayPage = pages.find((page) => page.date === today);
  const theme_ = localJournalTheme(today, pages.filter((page) => page.date < today).length);

  // Sunday: this week's; another day: last week's, if it was written in.
  const isSunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const target = isSunday ? mondayOfKey(today) : addDaysKey(mondayOfKey(today), -7);
  const wroteThatWeek = pages.some((page) => page.date >= target && page.date <= addDaysKey(target, 6));
  const due = !!weeks && !weeks.some((week) => week.weekStart === target) && wroteThatWeek;
  const summarize = useMutation({
    mutationFn: async () =>
      (
        await routed(
          () => journalApi.summarize(target),
          () => summaryHere(target),
        )
      ).value,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['journal', 'weeks'] }),
  });

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {/* Mel, 2026-10-11: the blocks in Mel's order (« Ranger les cartes »). */}
      <ArrangeableStack
        storageKey="notes.intime"
        gap={12}
        cards={[
          {
            id: 'today',
            name: L().notes.diary.today,
            node: (
              <>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.today, { backgroundColor: theme.colors.accent }]}
                  onPress={() => router.push({ pathname: '/journal/[date]', params: { date: today } })}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.todayLabel, { color: theme.colors.accentForeground }]}>
                      {L().notes.diary.todayLabel(theme_.title.toUpperCase())}
                      {todayPage?.mood ? `  ${MOOD_EMOJIS[todayPage.mood - 1]}` : ''}
                    </Text>
                    <Text style={[styles.todayTitle, { color: theme.colors.accentForeground }]}>
                      {todayPage && (todayPage.content.trim() || todayPage.answers?.some((item) => item.answer.trim()))
                        ? L().notes.diary.continue
                        : L().notes.diary.write}
                    </Text>
                  </View>
                  <Icon name="write" size={22} color={theme.colors.accentForeground} />
                </Pressable>
              </>
            ),
          },
          {
            id: 'weeks',
            name: L().notes.diary.weeks,
            node: (
              <>
                {due ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={summarize.isPending}
                    style={[
                      styles.card,
                      styles.row,
                      { backgroundColor: theme.colors.surfaceOverlay, borderColor: theme.colors.accent },
                    ]}
                    onPress={() => summarize.mutate()}
                  >
                    {summarize.isPending ? <ActivityIndicator color={theme.colors.accentText} /> : null}
                    <Text style={[styles.text, styles.flex, { color: theme.colors.inkPrimary, fontWeight: '600' }]}>
                      {summarize.isPending ? L().notes.diary.rereading : L().notes.diary.summary(isSunday)}
                    </Text>
                  </Pressable>
                ) : null}
                {summarize.isError ? (
                  <Text style={[styles.text, { color: theme.colors.danger }]}>{L().notes.diary.summaryFailed}</Text>
                ) : null}
                {weeks?.slice(0, 4).map((week) => (
                  <WeekCard key={week.weekStart} weekStart={week.weekStart} summary={week.summary} />
                ))}
                {weeksAway ? (
                  <Text style={[styles.more, { color: theme.colors.inkSecondary }]}>{L().notes.diary.away}</Text>
                ) : null}
              </>
            ),
          },
          {
            id: 'profile',
            name: L().notes.diary.profile,
            node: (
              <>
                <Pressable
                  accessibilityRole="button"
                  style={styles.link}
                  onPress={() => router.push('/journal/profile')}
                >
                  <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>
                    {L().notes.diary.profileLink}
                  </Text>
                </Pressable>
              </>
            ),
          },
          {
            id: 'pages',
            name: L().notes.diary.pages,
            node: (
              <>
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().notes.diary.pagesTitle}</Text>
                {pages.length === 0 ? (
                  <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().notes.diary.firstWeek}</Text>
                ) : (
                  pages.map((page) => {
                    const first =
                      page.content.trim() || page.answers?.find((item) => item.answer.trim())?.answer.trim() || '';
                    return (
                      <Pressable
                        key={page.id}
                        accessibilityRole="button"
                        style={[styles.page, { borderColor: theme.colors.borderHairline }]}
                        onPress={() => router.push({ pathname: '/journal/[date]', params: { date: page.date } })}
                      >
                        <Text style={[styles.pageDate, { color: theme.colors.inkPrimary }]}>
                          {journalDayLabel(page.date)}
                          {page.mood ? `  ${MOOD_EMOJIS[page.mood - 1]}` : ''}
                        </Text>
                        {first ? (
                          <Text style={[styles.text, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                            {first}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })
                )}
              </>
            ),
          },
        ]}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  today: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 16 },
  todayLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  todayTitle: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  text: { fontSize: 14, lineHeight: 20 },
  more: { fontSize: 13 },
  link: { minHeight: 44, justifyContent: 'center' },
  page: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 2 },
  pageDate: { fontSize: 15, fontWeight: '600' },
});
