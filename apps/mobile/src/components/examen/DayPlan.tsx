import { StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { Event, Task } from '@nexus/types';
import { listEventsBetween } from '../../offline/events-repo';
import { listPlanTasks, listTasks } from '../../offline/memoire-repo';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

export interface PlanItem {
  key: string;
  time: string | null;
  title: string;
  kind: 'event' | 'task';
  done: boolean;
}

// A day's plan: its calendar events, the tasks due that day and the evening
// examen's plan for it (2026-10-10), the timed ones first in order, then the
// rest.
export async function dayPlanItems(date: string): Promise<PlanItem[]> {
  const [events, open, done, plan] = await Promise.all([
    listEventsBetween(date, date).catch(() => [] as Event[]),
    listTasks('open').catch(() => [] as Task[]),
    listTasks('done').catch(() => [] as Task[]),
    listPlanTasks(date, date).catch(() => [] as Task[]),
  ]);
  const items: PlanItem[] = [
    ...events.map((event) => ({
      key: `event-${event.id}`,
      time: event.startTime ?? null,
      title: event.title,
      kind: 'event' as const,
      done: false,
    })),
    ...[...open, ...done, ...plan]
      .filter((task) => task.dueDate === date)
      .map((task) => ({
        key: `task-${task.id}`,
        time: task.dueTime ?? null,
        title: task.title,
        kind: 'task' as const,
        done: task.done,
      })),
  ];
  return items.sort(
    (a, b) => (a.time === null ? 1 : 0) - (b.time === null ? 1 : 0) || (a.time ?? '').localeCompare(b.time ?? ''),
  );
}

// Mel, 2026-10-06 — « un mini-calendrier juste pour la journée »: the
// examen's end shows tomorrow's.
export function DayPlan({ date, title }: { date: string; title: string }) {
  const theme = useTheme();
  const { data: items = [] } = useQuery({ queryKey: ['memoire', 'day-plan', date], queryFn: () => dayPlanItems(date) });
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.title, { color: theme.colors.inkSecondary }]}>{title}</Text>
      {items.length === 0 ? (
        <Text style={[styles.empty, { color: theme.colors.inkSecondary }]}>{L().cap.examen.nothingPlanned}</Text>
      ) : (
        items.map((item) => (
          <View key={item.key} style={styles.row}>
            <Text style={[styles.time, { color: theme.colors.accentText }]}>{item.time ?? '—'}</Text>
            <View
              style={[
                styles.dot,
                item.kind === 'event'
                  ? { backgroundColor: theme.colors.accent }
                  : { borderColor: theme.colors.accent, borderWidth: 1.5 },
              ]}
            />
            <Text
              style={[
                styles.item,
                { color: item.done ? theme.colors.inkDisabled : theme.colors.inkPrimary },
                item.done && styles.doneText,
              ]}
              numberOfLines={2}
            >
              {item.done ? '✓ ' : ''}
              {item.title}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  title: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  empty: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 },
  time: { width: 44, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  item: { flex: 1, fontSize: 15 },
  doneText: { textDecorationLine: 'line-through' },
});
