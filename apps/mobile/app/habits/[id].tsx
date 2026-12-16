import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useHabit, useHabitLogs, useUpdateHabit } from '../../src/hooks/useHabits';
import { HabitHeatmap } from '../../src/components/habits/HabitHeatmap';
import { HabitFormModal } from '../../src/components/habits/HabitFormModal';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

const frequencyLabels = (): Record<string, string> => ({ daily: L().cap.habits.daily, weekly: L().cap.habits.weekly });

export default function HabitDetailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { data: habit, isLoading, isError } = useHabit(id ?? '');
  const { data: logs } = useHabitLogs(id ?? '');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const updateHabit = useUpdateHabit();

  function onArchive(): void {
    if (!habit || updateHabit.isPending) {
      return;
    }
    Alert.alert(L().cap.habits.archiveQuestion, L().cap.habits.archiveHint, [
      { text: L().cap.habits.cancel, style: 'cancel' },
      {
        text: L().cap.habits.archive,
        style: 'destructive',
        onPress: () => {
          updateHabit.mutate(
            { id: habit.id, archived: true },
            {
              onSuccess: () => router.back(),
              onError: () => Alert.alert(L().cap.habits.error, L().cap.habits.archiveFailed),
            },
          );
        },
      },
    ]);
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.habits.loading}</Text>
      </View>
    );
  }

  if (isError || !habit) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.habits.notFound}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: habit.colour }]} />
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {habit.icon} {habit.name}
        </Text>
      </View>
      <Text style={[styles.streak, { color: theme.colors.inkPrimary }]}>
        {L().cap.habits.streak(habit.streak)}
      </Text>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{frequencyLabels()[habit.frequency] ?? habit.frequency}</Text>

      <View style={styles.heatmapWrapper}>
        <HabitHeatmap logs={logs ?? []} colour={habit.colour} />
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          style={[styles.editButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
          onPress={() => setIsEditOpen(true)}
        >
          <Text style={[styles.editButtonText, { color: theme.colors.accentForeground }]}>{L().cap.habits.editButton}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={updateHabit.isPending}
          style={[styles.archiveButton, { borderRadius: theme.rounded.md }]}
          onPress={onArchive}
        >
          <Text style={[styles.archiveButtonText, { color: theme.colors.danger }]}>
            {updateHabit.isPending ? L().cap.habits.archiving : L().cap.habits.archive}
          </Text>
        </Pressable>
      </View>

      <HabitFormModal open={isEditOpen} habit={habit} onClose={() => setIsEditOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  streak: {
    fontSize: 15,
    marginBottom: 2,
  },
  meta: {
    fontSize: 12,
  },
  heatmapWrapper: {
    marginTop: 24,
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  editButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  editButtonText: {
    fontWeight: '500',
  },
  archiveButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'flex-start',
  },
  archiveButtonText: {
    fontWeight: '500',
  },
});
