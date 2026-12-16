import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Task } from '@nexus/types';
import { deleteTask, listPlanTasks, listTasks, saveTask, settlePlanTask } from '../../offline/memoire-repo';
import * as trainingRepo from '../../offline/training-repo';
import { addDaysKey } from '../../lib/week';
import { localDayKey } from '../../lib/void-day';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// How far back the evenings of plans not followed are counted.
const STREAK_DAYS = 7;

interface Review {
  planned: Task[];
  // The last evening examen's plan for today (2026-10-10).
  plan: Task[];
  extras: string[];
  // Over-planning these last days: what is planned and done on average.
  heavy: { planned: number; done: number } | null;
}

const pending = (task: Task) => task.origin === 'plan' && !task.done;

// Today's plan: what was done, what was missed, and how many evenings in a
// row (today included) a part of the plan was missed.
export async function planOutcome(today: string): Promise<{ done: number; missed: number; streak: number }> {
  const plan = await listPlanTasks(addDaysKey(today, -STREAK_DAYS), today).catch(() => [] as Task[]);
  const missedOn = (day: string) => plan.some((task) => task.dueDate === day && task.origin === 'missed');
  let streak = 0;
  for (let back = 0; back <= STREAK_DAYS && missedOn(addDaysKey(today, -back)); back += 1) streak += 1;
  const todays = plan.filter((task) => task.dueDate === today);
  return {
    done: todays.filter((task) => task.done).length,
    missed: todays.filter((task) => task.origin === 'missed').length,
    streak,
  };
}

async function reviewOf(today: string): Promise<Review> {
  const [open, done, plan, workouts] = await Promise.all([
    listTasks('open'),
    listTasks('done'),
    listPlanTasks(addDaysKey(today, -3), today),
    trainingRepo.listWorkouts().catch(() => []),
  ]);
  const all = [...open, ...done];
  const doneOn = (task: Task) => (task.doneAt ? localDayKey(new Date(task.doneAt)) : null);
  const planned = all.filter((task) => task.dueDate === today).sort((a, b) => Number(a.done) - Number(b.done));
  const extras = [
    ...done.filter((task) => doneOn(task) === today && task.dueDate !== today).map((task) => task.title),
    ...workouts
      .filter((workout) => workout.date === today && workout.endedAt)
      .map((workout) => L().cap.examen.session(workout.name)),
  ];
  const days = [1, 2, 3].map((back) => addDaysKey(today, -back));
  const stats = days.map((day) => {
    const tasks = [...all, ...plan].filter((task) => task.dueDate === day);
    return { planned: tasks.length, done: tasks.filter((task) => task.done).length };
  });
  const over = stats.filter((day) => day.planned >= 3 && day.done / day.planned < 0.6);
  const heavy =
    over.length >= 2
      ? {
          planned: Math.round(over.reduce((sum, day) => sum + day.planned, 0) / over.length),
          done: Math.round(over.reduce((sum, day) => sum + day.done, 0) / over.length),
        }
      : null;
  return { planned, plan: plan.filter((task) => task.dueDate === today), extras, heavy };
}

// Mel, 2026-10-06 — the examen opens on the day: what was planned (✅ done,
// ↪️ not done: tomorrow / later / dropped), what was done on top (⭐,
// congratulated), and some help when the plans keep overflowing.
// Mel, 2026-10-10 — « le soir me redemande ce que j'ai fait, puis valide ce
// qui a été fait ou non, puis félicite ou relève l'information. Si plusieurs
// jours d'affilée, le dit de manière constructive »: the last examen's plan,
// line by line — done, not done, or not done and again tomorrow.
export function PlanReview({ today }: { today: string }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['memoire', 'examen-review', today], queryFn: () => reviewOf(today) });
  const { data: outcome } = useQuery({
    queryKey: ['memoire', 'examen-plan-outcome', today],
    queryFn: () => planOutcome(today),
  });
  const act = useMutation({
    mutationFn: async ({ task, to }: { task: Task; to: 'tomorrow' | 'later' | 'drop' }) => {
      if (to === 'drop') await deleteTask(task.id);
      else await saveTask(task.id, { title: task.title, dueDate: to === 'tomorrow' ? addDaysKey(today, 1) : null });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['memoire'] }),
  });
  const settle = useMutation({
    mutationFn: ({ task, outcome }: { task: Task; outcome: 'done' | 'missed' | 'again' }) =>
      settlePlanTask(task.id, outcome, addDaysKey(today, 1)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['memoire'] }),
  });

  if (!data || (data.planned.length === 0 && data.plan.length === 0 && data.extras.length === 0)) return null;
  const doneCount = data.planned.filter((task) => task.done).length;
  const planDone = data.plan.filter((task) => task.done).length;
  const planSettled = data.plan.length > 0 && !data.plan.some(pending);
  const busy = act.isPending || settle.isPending;

  const small = (label: string, onPress: () => void, danger = false) => (
    <Pressable
      accessibilityRole="button"
      style={[styles.small, { borderColor: danger ? theme.colors.danger : theme.colors.accent }]}
      onPress={onPress}
      disabled={busy}
    >
      <Text style={[styles.smallText, { color: danger ? theme.colors.danger : theme.colors.accentText }]}>{label}</Text>
    </Pressable>
  );

  const planWord = (): string | null => {
    if (!planSettled || !outcome) return null;
    if (outcome.missed === 0) return L().cap.examen.allDone;
    if (outcome.streak >= 2) return L().cap.examen.tooMuch(outcome.streak);
    return planDone > 0 ? L().cap.examen.partly(planDone, data.plan.length) : L().cap.examen.noneDone;
  };
  const word = planWord();

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      {data.plan.length > 0 ? (
        <>
          <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>
            {L().cap.examen.lastPlan(planDone, data.plan.length)}
          </Text>
          {data.plan.map((task) => (
            <View key={task.id} style={styles.block}>
              <Text
                style={[
                  styles.line,
                  { color: task.origin === 'missed' ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                ]}
              >
                {task.done ? '✅ ' : task.origin === 'missed' ? '✗ ' : '❔ '}
                {task.dueTime ? `${task.dueTime} · ` : ''}
                {task.title}
              </Text>
              {pending(task) ? (
                <View style={styles.actions}>
                  {small(L().cap.examen.doneButton, () => settle.mutate({ task, outcome: 'done' }))}
                  {small(L().cap.examen.notDone, () => settle.mutate({ task, outcome: 'missed' }))}
                  {small(L().cap.examen.tomorrowButton, () => settle.mutate({ task, outcome: 'again' }))}
                </View>
              ) : null}
            </View>
          ))}
          {word ? (
            <View style={[styles.tip, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <Text style={[styles.line, { color: theme.colors.inkPrimary }]}>{word}</Text>
            </View>
          ) : null}
        </>
      ) : null}
      {data.planned.length > 0 ? (
        <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>
          {L().cap.examen.tasks(doneCount, data.planned.length, data.extras.length)}
        </Text>
      ) : null}
      {data.planned.map((task) => (
        <View key={task.id} style={styles.block}>
          <Text style={[styles.line, { color: task.done ? theme.colors.inkPrimary : theme.colors.inkSecondary }]}>
            {task.done ? '✅ ' : '↪️ '}
            {task.title}
          </Text>
          {task.done ? null : (
            <View style={styles.actions}>
              {small(L().cap.examen.tomorrowButton, () => act.mutate({ task, to: 'tomorrow' }))}
              {small(L().cap.examen.later, () => act.mutate({ task, to: 'later' }))}
              {small(
                L().cap.examen.drop,
                () =>
                  Alert.alert(L().cap.examen.dropQuestion(task.title), L().cap.examen.dropBody, [
                    { text: L().cap.examen.keep, style: 'cancel' },
                    {
                      text: L().cap.examen.drop,
                      style: 'destructive',
                      onPress: () => act.mutate({ task, to: 'drop' }),
                    },
                  ]),
                true,
              )}
            </View>
          )}
        </View>
      ))}
      {data.extras.length > 0 ? (
        <>
          <Text style={[styles.bravo, { color: theme.colors.accentText }]}>
            {L().cap.examen.bravo(data.extras.length)}
          </Text>
          {data.extras.map((extra) => (
            <Text key={extra} style={[styles.line, { color: theme.colors.inkPrimary }]}>
              ⭐ {extra}
            </Text>
          ))}
        </>
      ) : null}
      {data.heavy && !(outcome && outcome.streak >= 2) ? (
        <View style={[styles.tip, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Text style={[styles.line, { color: theme.colors.inkPrimary }]}>
            {L().cap.labels.heavyPlan(data.heavy.planned, data.heavy.done)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  title: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  block: { gap: 6 },
  line: { fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 8, marginLeft: 24 },
  small: { minHeight: 36, borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 10, justifyContent: 'center' },
  smallText: { fontSize: 13, fontWeight: '600' },
  bravo: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  tip: { borderRadius: 12, padding: 10 },
});
