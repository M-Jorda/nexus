import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import type { Task } from '@nexus/types';
import { useSaveTask, useTasks } from '../../hooks/useMemoire';
import { dueLabel, isOverdue } from '../../lib/memoire';
import { EntryRow } from '../ui/EntryRow';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { AiBadge, EmptyState, MemoireOffline } from './MemoireBits';
import { TaskSheet } from './TaskSheet';
import { L } from '../../i18n';

// Mémoire → Tâches (Story 17.3, FR-34): open tasks by due date, quick add,
// one-tap check-off, tap to edit. "Faites" shows the last 100 done.
export function TasksPane() {
  const theme = useTheme();
  const [showDone, setShowDone] = useState(false);
  const [title, setTitle] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const { data: tasks, isError, refetch, isRefetching } = useTasks(showDone ? 'done' : 'open');
  const saveTask = useSaveTask();

  function add(): void {
    const trimmed = title.trim();
    if (!trimmed) {
      return;
    }
    // Optimistic (queued while the PC is away): clear at once.
    saveTask.mutate({ input: { title: trimmed } });
    setTitle('');
  }

  function toggle(task: Task): void {
    saveTask.mutate({
      id: task.id,
      input: { title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, done: !task.done },
    });
  }

  if (!tasks && isError) {
    return <MemoireOffline />;
  }

  return (
    <View style={styles.container}>
      {!showDone ? (
        <View
          style={[
            styles.field,
            { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
          ]}
        >
          <TextField
            value={title}
            onChangeText={setTitle}
            onSubmitEditing={add}
            returnKeyType="done"
            placeholder={L().memoire.tasks.add}
            placeholderTextColor={theme.colors.inkSecondary}
            accessibilityLabel={L().memoire.tasks.newLabel}
            style={[styles.input, { color: theme.colors.inkPrimary }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().memoire.tasks.addLabel}
            disabled={!title.trim()}
            style={[styles.iconButton, !title.trim() && styles.disabled]}
            onPress={add}
          >
            <Icon name="plus" size={20} color={theme.colors.accentText} />
          </Pressable>
        </View>
      ) : null}
      <FlatList
        contentContainerStyle={styles.listContent}
        data={tasks ?? []}
        keyExtractor={(task) => task.id}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
        ListEmptyComponent={<EmptyState text={showDone ? L().memoire.tasks.noneDone : L().memoire.tasks.nothing} />}
        renderItem={({ item: task }) => {
          const label = dueLabel(task.dueDate, task.dueTime);
          const late = !task.done && isOverdue(task.dueDate, task.dueTime);
          return (
            <EntryRow
              onPress={() => setEditing(task)}
              aside={
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: task.done }}
                  accessibilityLabel={
                    task.done ? L().memoire.tasks.reopen(task.title) : L().memoire.tasks.markDone(task.title)
                  }
                  style={styles.iconButton}
                  onPress={() => toggle(task)}
                >
                  <Icon
                    name={task.done ? 'checkSquare' : 'square'}
                    size={22}
                    color={task.done ? theme.colors.accentText : theme.colors.inkSecondary}
                  />
                </Pressable>
              }
            >
              <Text
                style={[
                  styles.title,
                  { color: task.done ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                  task.done && styles.doneTitle,
                ]}
                numberOfLines={2}
              >
                {task.title}
              </Text>
              {label || task.origin === 'ai' ? (
                <View style={styles.metaRow}>
                  {label ? (
                    <Text style={[styles.meta, { color: late ? theme.colors.danger : theme.colors.inkSecondary }]}>
                      {late ? L().memoire.tasks.late(label) : label}
                    </Text>
                  ) : null}
                  {task.origin === 'ai' ? <AiBadge /> : null}
                </View>
              ) : null}
            </EntryRow>
          );
        }}
        ListFooterComponent={
          <Pressable accessibilityRole="button" style={styles.toggle} onPress={() => setShowDone((value) => !value)}>
            <Text style={[styles.toggleText, { color: theme.colors.accentText }]}>
              {showDone ? L().memoire.tasks.showOpen : L().memoire.tasks.showDone}
            </Text>
          </Pressable>
        }
      />
      <TaskSheet task={editing} onClose={() => setEditing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  input: {
    flex: 1,
    minHeight: 48,
    fontSize: 14,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  listContent: {
    paddingHorizontal: 8,
    paddingBottom: 24,
  },
  title: {
    fontSize: 15,
  },
  doneTitle: {
    textDecorationLine: 'line-through',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
  },
  toggle: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
