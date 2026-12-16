import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Habit } from '@nexus/types';
import { useHabitsList, useLogHabit } from '../../src/hooks/useHabits';
import { SkeletonRow } from '../../src/components/ui/SkeletonRow';
import { HabitRow } from '../../src/components/habits/HabitRow';
import { HabitFormModal } from '../../src/components/habits/HabitFormModal';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Menu → Organisation → Habitudes (Story 15.2: was a bottom tab).
export default function HabitsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: habits, isLoading, isError, refetch, isRefetching } = useHabitsList();
  const logHabit = useLogHabit();
  const [isFormOpen, setIsFormOpen] = useState(false);

  function onNewHabit(): void {
    setIsFormOpen(true);
  }

  function onToggle(habit: Habit): void {
    if (logHabit.isPending) {
      return;
    }
    logHabit.mutate({ id: habit.id, completed: !habit.completedToday });
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        {[1, 2, 3, 4, 5].map((n) => (
          <SkeletonRow key={n} />
        ))}
      </View>
    );
  }

  if (!habits && isError) {
    return (
      <View style={styles.placeholder}>
        <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>{L().cap.habits.loadError}</Text>
        <Pressable
          accessibilityRole="button"
          style={[styles.retryButton, { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md }]}
          onPress={() => refetch()}
        >
          <Text style={[styles.retryButtonText, { color: theme.colors.inkPrimary }]}>{L().cap.habits.retry}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={habits ?? []}
        keyExtractor={(habit) => habit.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              style={[styles.newButton, { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
              onPress={onNewHabit}
            >
              <Text style={[styles.newButtonText, { color: theme.colors.accentForeground }]}>{L().cap.habits.new}</Text>
            </Pressable>
          </View>
        }
        // No CTA button here — ListHeaderComponent renders even when the
        // list is empty, and its "Nouvelle habitude" button already covers
        // this state; a second button here would just duplicate it.
        ListEmptyComponent={
          <View style={styles.placeholder}>
            <Text style={[styles.placeholderText, { color: theme.colors.inkSecondary }]}>
              {L().cap.habits.empty}
            </Text>
          </View>
        }
        renderItem={({ item: habit }) => (
          <HabitRow
            habit={habit}
            onPress={() => router.push(`/habits/${habit.id}`)}
            onToggle={() => onToggle(habit)}
          />
        )}
      />

      <HabitFormModal open={isFormOpen} onClose={() => setIsFormOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  newButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  newButtonText: {
    fontWeight: '500',
    fontSize: 13,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
    paddingVertical: 64,
  },
  placeholderText: {
    fontSize: 15,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
  },
  retryButtonText: {
    fontWeight: '500',
  },
});
