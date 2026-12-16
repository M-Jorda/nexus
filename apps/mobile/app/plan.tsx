import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Task } from '@nexus/types';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { TextField } from '../src/components/ui/TextField';
import { DayPlan } from '../src/components/examen/DayPlan';
import {
  createPlanTask,
  listPlanTasks,
  listTasks,
  markPlanMade,
  saveTask,
  settlePlanTask,
} from '../src/offline/memoire-repo';
import { todayDateKey } from '../src/lib/format';
import { addDaysKey } from '../src/lib/week';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Mel, 2026-11-14 — « que vas-tu faire demain, avec les heures » asked at
// 21:30 was the heaviest of the evening: the day's plan is made in the
// morning instead, in a minute. The day as it stands (events, tasks due),
// what to pick up in one tap (yesterday's lines not done, tasks without a
// date), and a line to add one (« 14h appeler Léa »: the hour is read). The
// lines are the day's plan (origin 'plan'), ticked at the evening.

const RESUME_UNDATED = 5;

interface Resume {
  task: Task;
  // A line of yesterday's plan not done (else a task without a date).
  missed: boolean;
}

const fold = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

async function resumeOf(today: string): Promise<Resume[]> {
  const yesterday = addDaysKey(today, -1);
  const [before, planned, open] = await Promise.all([
    listPlanTasks(yesterday, yesterday).catch(() => [] as Task[]),
    listPlanTasks(today, today).catch(() => [] as Task[]),
    listTasks('open').catch(() => [] as Task[]),
  ]);
  const already = new Set([...planned, ...open.filter((task) => task.dueDate === today)].map((task) => fold(task.title)));
  const missed = before.filter((task) => !task.done && !already.has(fold(task.title)));
  const undated = open.filter((task) => !task.dueDate).slice(0, RESUME_UNDATED);
  return [...missed.map((task) => ({ task, missed: true })), ...undated.map((task) => ({ task, missed: false }))];
}

// « 14h appeler Léa », « appeler Léa à 14h30 », « 9:15 run »: the hour, and
// the rest as the title.
function parsePlanLine(text: string): { title: string; time: string | null } {
  const match = /(?:^|\s)(?:à\s+|at\s+|a\s+las\s+)?(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?=\s|$)/iu.exec(text);
  if (!match) return { title: text.trim(), time: null };
  const hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  if (hours > 23 || minutes > 59) return { title: text.trim(), time: null };
  const title = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim();
  if (!title) return { title: text.trim(), time: null };
  return { title, time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}` };
}

export default function PlanScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const today = todayDateKey();
  const [line, setLine] = useState('');
  const { data: resume = [] } = useQuery({ queryKey: ['memoire', 'plan-resume', today], queryFn: () => resumeOf(today) });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['memoire'] });
  const pick = useMutation({
    mutationFn: async ({ task, missed }: Resume) => {
      if (missed) {
        await createPlanTask(task.title, today);
        // Yesterday's line is settled: not done, taken up today.
        if (task.origin === 'plan') await settlePlanTask(task.id, 'missed', today);
      } else {
        await saveTask(task.id, { title: task.title, dueDate: today });
      }
      await markPlanMade(today);
    },
    onSuccess: refresh,
  });
  const add = useMutation({
    mutationFn: async (text: string) => {
      const { title, time } = parsePlanLine(text);
      await createPlanTask(title, today, time);
      await markPlanMade(today);
    },
    onSuccess: () => {
      setLine('');
      void refresh();
    },
  });

  function submit(): void {
    if (line.trim() && !add.isPending) add.mutate(line);
  }

  async function go(): Promise<void> {
    if (line.trim()) await add.mutateAsync(line).catch(() => undefined);
    await markPlanMade(today);
    await refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
        {L().cap.plan.title}
      </Text>
      <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.plan.hint}</Text>

      <DayPlan date={today} title={L().cap.plan.dayTitle} />

      {resume.length > 0 ? (
        <View style={card}>
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.plan.resumeTitle}</Text>
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.plan.resumeHint}</Text>
          <View style={styles.chips}>
            {resume.map((item) => (
              <Pressable
                key={item.task.id}
                accessibilityRole="button"
                accessibilityLabel={L().cap.plan.addLabel(item.task.title)}
                disabled={pick.isPending}
                style={[styles.chip, { borderColor: theme.colors.accent }]}
                onPress={() => pick.mutate(item)}
              >
                <Text style={[styles.chipText, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                  ＋ {item.task.title}
                  {item.missed ? (
                    <Text style={{ color: theme.colors.inkSecondary }}> · {L().cap.plan.fromYesterday}</Text>
                  ) : null}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={card}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.plan.addTitle}</Text>
        <View style={styles.addRow}>
          <TextField
            accessibilityLabel={L().cap.plan.addTitle}
            value={line}
            onChangeText={setLine}
            placeholder={L().cap.plan.addPlaceholder}
            placeholderTextColor={theme.colors.inkDisabled}
            returnKeyType="done"
            onSubmitEditing={submit}
            maxLength={200}
            style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!line.trim() || add.isPending}
            style={[styles.addButton, { borderColor: theme.colors.accent }, !line.trim() && styles.disabled]}
            onPress={submit}
          >
            <Text style={[styles.addText, { color: theme.colors.accentText }]}>{L().cap.plan.add}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        style={[styles.button, { backgroundColor: theme.colors.accent }]}
        onPress={() => void go()}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().cap.plan.go}</Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { fontSize: 22, fontWeight: '800' },
  hint: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, maxWidth: '100%' },
  chipText: { fontSize: 14, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  addButton: { minHeight: 44, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  addText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
