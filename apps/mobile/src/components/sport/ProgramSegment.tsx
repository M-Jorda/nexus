import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePlannedSessions } from '../../hooks/usePlannedSessions';
import type { PlannedSession } from '../../lib/program-week';
import { formatElapsed, formatShortDate, sessionDurationSeconds } from '../../lib/training-format';
import { todayDateKey } from '../../lib/format';
import { addDaysKey, mondayOfKey } from '../../lib/week';
import { PlannedSessionSheet } from '../workouts/PlannedSessionSheet';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { dayKeyDate, formatDate } from '../../i18n/format';

// « Lun. », « Mon », « Lun »: the short weekday in the language in use.
const dayName = (key: string) => {
  const name = formatDate(dayKeyDate(key), { weekday: 'short' });
  return name.charAt(0).toUpperCase() + name.slice(1);
};

// « 23 oct. · 1 h 12 · 33 séries · Row, Curl… »: what « Démarrer » copies.
function lastTimeLine(session: PlannedSession, today: string): string | null {
  const last = session.last;
  if (!last) return null;
  const seconds = sessionDurationSeconds(last);
  const sets = last.exercises.reduce((sum, entry) => sum + entry.sets.filter((set) => set.completedAt).length, 0);
  return [
    L().sport.program.lastTime(formatShortDate(last.date, today)),
    seconds ? formatElapsed(seconds) : null,
    L().sport.workouts.sets(sets),
  ]
    .filter(Boolean)
    .join(' · ');
}

// Mel, 2026-10-21 — Sport → Programme. Mel, 2026-11-02 — « je ne vois pas ce
// que cet onglet me sert si c'est juste pour le nom de ma prochaine séance »:
// the calendar's sessions of the week one by one (a day with two counts two),
// the next one with what it copies and started in a tap; the coach prepares
// only that one, and planning is offered only when nothing is planned.
export function ProgramSegment() {
  const theme = useTheme();
  const router = useRouter();
  const today = todayDateKey();
  const monday = mondayOfKey(today);
  const { sessions, start } = usePlannedSessions(monday, addDaysKey(monday, 13));
  const [planOpen, setPlanOpen] = useState(false);

  const week = useMemo(() => sessions.filter((session) => session.date <= addDaysKey(monday, 6)), [sessions, monday]);
  const next = sessions.find((session) => session.status === 'today' || session.status === 'upcoming') ?? null;
  const doneCount = week.filter((session) => session.status === 'done').length;
  const leftCount = week.filter((session) => session.status === 'today' || session.status === 'upcoming').length;
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        <ArrangeableStack
          storageKey="sport.programme"
          cards={[
            {
              id: 'next',
              name: L().sport.program.next,
              node: next ? (
                <View style={card}>
                  <Text style={[styles.eyebrow, soft]}>
                    {next.status === 'today'
                      ? L().sport.program.today
                      : `${dayName(next.date)} ${formatShortDate(next.date, today)}`}
                  </Text>
                  <Text accessibilityRole="header" style={[styles.nextTitle, ink]} numberOfLines={1}>
                    {next.title}
                  </Text>
                  {lastTimeLine(next, today) ? (
                    <Text style={[styles.hint, soft]}>{lastTimeLine(next, today)}</Text>
                  ) : null}
                  {next.status === 'today' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={L().sport.workouts.startThis(next.title)}
                      style={[styles.button, { backgroundColor: theme.colors.accent }]}
                      onPress={() => void start(next)}
                    >
                      <Icon
                        name="play"
                        size={16}
                        color={theme.colors.accentForeground}
                        fill={theme.colors.accentForeground}
                      />
                      <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().sport.program.start}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable accessibilityRole="button" onPress={() => setPlanOpen(true)} style={styles.link}>
                    <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().sport.program.prepare}</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={card}>
                  <Text style={[styles.hint, soft]}>{L().sport.program.nothing}</Text>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.button, { backgroundColor: theme.colors.accent }]}
                    onPress={() => router.push('/calendar')}
                  >
                    <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>
                      {L().sport.program.plan}
                    </Text>
                  </Pressable>
                </View>
              ),
            },
            {
              id: 'week',
              name: L().sport.program.week,
              node: (
                <View style={card}>
                  <Text accessibilityRole="header" style={[styles.title, ink]}>
                    {L().sport.program.week}
                  </Text>
                  <Text style={[styles.hint, soft]}>
                    {L().sport.program.weekCount(doneCount, leftCount)}
                  </Text>
                  {week.map((session) => (
                    <Pressable
                      key={session.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatShortDate(session.date, today)}, ${session.title}, ${L().sport.program.status[session.status]}`}
                      disabled={session.doneId === null && session.status !== 'today'}
                      style={styles.line}
                      onPress={() =>
                        session.doneId ? router.push(`/workouts/${session.doneId}`) : void start(session)
                      }
                    >
                      <Text
                        style={[
                          styles.lineDay,
                          session.date === today ? { color: theme.colors.accentText, fontWeight: '700' } : soft,
                        ]}
                      >
                        {dayName(session.date)}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.lineTitle,
                          session.status === 'missed' ? { color: theme.colors.inkDisabled } : ink,
                        ]}
                      >
                        {session.title}
                      </Text>
                      {session.status === 'done' ? (
                        <Icon name="check" size={16} strokeWidth={3} color={theme.colors.successText} />
                      ) : session.status === 'today' ? (
                        <Icon name="play" size={14} color={theme.colors.accentText} fill={theme.colors.accentText} />
                      ) : session.status === 'missed' ? (
                        <Text style={[styles.lineMark, { color: theme.colors.inkDisabled }]}>{L().sport.program.status.missed}</Text>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              ),
            },
          ]}
        />
      </ScrollView>
      <PlannedSessionSheet open={planOpen} onClose={() => setPlanOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 8, paddingBottom: 32 },
  card: { marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 16, borderWidth: 1, gap: 8 },
  title: { fontSize: 15, fontWeight: '700' },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  nextTitle: { fontSize: 20, fontWeight: '700' },
  hint: { fontSize: 12 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 12,
  },
  buttonText: { fontSize: 15, fontWeight: '700' },
  link: { alignSelf: 'center', minHeight: 36, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  lineDay: { width: 36, fontSize: 13 },
  lineTitle: { flex: 1, fontSize: 15 },
  lineMark: { fontSize: 12 },
});
