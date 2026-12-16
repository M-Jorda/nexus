import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useMutationState, useQuery } from '@tanstack/react-query';
import { prioritiesOfWeek, type Task, type UpdatePersonalInfoRequest } from '@nexus/types';
import { useMe, useUpdatePersonalInfo } from '../../hooks/useUser';
import { useActiveBattles, useSocleRegularity } from '../../hooks/useVoies';
import { listPlanTasks } from '../../offline/memoire-repo';
import { livedDayKey } from '../../lib/format';
import { localDayKey } from '../../lib/void-day';
import { addDaysKey, mondayOfKey } from '../../lib/week';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const PRIORITIES = 3;

// The week the priorities are written for: the next one from Saturday on.
function priorityWeek(today: string): string {
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = mondayOfKey(today);
  return day === 6 || day === 0 ? addDaysKey(monday, 7) : monday;
}

// Mel, 2026-10-10 — Cap, « Aujourd'hui »: this week's three priorities.
// Mel, 2026-10-24: from Saturday on, the next week's too, once written.
export function WeekPriorities() {
  const theme = useTheme();
  const { data: me } = useMe();
  const today = livedDayKey();
  const monday = mondayOfKey(today);
  const target = priorityWeek(today);
  const current = prioritiesOfWeek(me?.personalInfo, monday);
  const next = target !== monday ? prioritiesOfWeek(me?.personalInfo, target) : [];
  if (current.length === 0 && next.length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.accent }]}>
      {current.length > 0 ? (
        <>
          <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{L().cap.week.priorities}</Text>
          <PriorityList items={current} />
        </>
      ) : null}
      {next.length > 0 ? (
        <>
          <Text style={[styles.eyebrow, current.length > 0 && styles.gap, { color: theme.colors.inkSecondary }]}>
            {L().cap.week.nextWeek}
          </Text>
          <PriorityList items={next} />
        </>
      ) : null}
    </View>
  );
}

function PriorityList({ items }: { items: string[] }) {
  const theme = useTheme();
  return items.map((item, index) => (
    <Text key={`${index}-${item}`} style={[styles.priority, { color: theme.colors.inkPrimary }]}>
      {index + 1}. {item}
    </Text>
  ));
}

// Mel, 2026-10-10 — Cap, « Pause »: the week so far (the projects' steps
// done, the full days, the evening plan) and the three priorities, written
// for this week — or the next one from Saturday on.
export function WeekReviewCard() {
  const theme = useTheme();
  const today = livedDayKey();
  const monday = mondayOfKey(today);
  const target = priorityWeek(today);
  const { data: me } = useMe();
  const update = useUpdatePersonalInfo();
  const { data: projects } = useActiveBattles();
  const { data: regularity } = useSocleRegularity();
  const { data: plan = [] } = useQuery({
    queryKey: ['memoire', 'week-plan', monday, today],
    queryFn: () => listPlanTasks(monday, today).catch(() => [] as Task[]),
  });
  // Mel, 2026-10-24: once saved — on the phone, the PC away or not — the
  // priorities are read, not typed; « Modifier » opens the fields again.
  const own = prioritiesOfWeek(me?.personalInfo, target);
  const [items, setItems] = useState<string[]>(['', '', '']);
  const [editing, setEditing] = useState(own.length === 0);
  // A save still in the queue (the PC away), even from before a restart.
  const waiting = useMutationState({
    filters: { mutationKey: ['user', 'personal-info'], status: 'pending' },
    select: (mutation) =>
      mutation.state.isPaused && (mutation.state.variables as UpdatePersonalInfoRequest).weekPriorities !== undefined,
  }).some(Boolean);

  useEffect(() => {
    setItems(Array.from({ length: PRIORITIES }, (_, i) => own[i] ?? ''));
    setEditing(own.length === 0);
    // When the week or what was saved changes.
  }, [target, own.join('|')]);

  const steps = (projects ?? [])
    .flatMap((project) => project.tasks)
    .filter((task) => task.doneAt && localDayKey(new Date(task.doneAt)) >= monday).length;
  const daily = (regularity?.socles ?? []).filter((socle) => socle.required && !socle.timesPerWeek);
  const days = Array.from({ length: 7 }, (_, i) => addDaysKey(monday, i)).filter((day) => day <= today);
  const fullDays =
    daily.length === 0 ? null : days.filter((day) => daily.every((socle) => socle.done.includes(day))).length;
  const planDone = plan.filter((task) => task.done).length;
  const planMissed = plan.filter((task) => task.origin === 'missed').length;
  const next = target !== monday;

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>{L().cap.week.title}</Text>
      <Text style={[styles.line, { color: theme.colors.inkPrimary }]}>{L().cap.week.steps(steps)}</Text>
      {fullDays !== null ? (
        <Text style={[styles.line, { color: theme.colors.inkPrimary }]}>
          {L().cap.week.fullDays(fullDays, days.length)}
        </Text>
      ) : null}
      {plan.length > 0 ? (
        <Text style={[styles.line, { color: theme.colors.inkPrimary }]}>{L().cap.week.plan(planDone, planMissed)}</Text>
      ) : null}

      <Text style={[styles.eyebrow, styles.gap, { color: theme.colors.inkSecondary }]}>
        {L().cap.week.three(!!next)}
      </Text>
      {editing ? (
        <>
          {items.map((item, index) => (
            <TextField
              key={index}
              value={item}
              onChangeText={(text) =>
                setItems((current) => current.map((value, i) => (i === index ? text.slice(0, 120) : value)))
              }
              placeholder={L().cap.week.priority(index + 1)}
              placeholderTextColor={theme.colors.inkDisabled}
              accessibilityLabel={L().cap.week.priority(index + 1)}
              style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            style={[styles.save, { backgroundColor: theme.colors.accent }]}
            onPress={() => {
              const kept = items.map((item) => item.trim()).filter(Boolean);
              update.mutate({ weekPriorities: { week: target, items: kept } });
              setEditing(kept.length === 0);
            }}
          >
            <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().cap.week.save}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <PriorityList items={own} />
          {waiting ? (
            <Text style={[styles.status, { color: theme.colors.inkSecondary }]}>{L().cap.week.waiting}</Text>
          ) : null}
          {update.isError ? (
            <Text style={[styles.status, { color: theme.colors.danger }]}>{L().cap.week.failed}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            style={[styles.save, styles.edit, { borderColor: theme.colors.borderHairline }]}
            onPress={() => setEditing(true)}
          >
            <Text style={[styles.saveText, { color: theme.colors.inkPrimary }]}>{L().cap.week.edit}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  gap: { marginTop: 8 },
  line: { fontSize: 15 },
  priority: { fontSize: 15, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontSize: 15 },
  save: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 15, fontWeight: '700' },
  edit: { borderWidth: 1 },
  status: { fontSize: 13 },
});
