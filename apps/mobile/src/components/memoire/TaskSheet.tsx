import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Task } from '@nexus/types';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useDeleteTask, useSaveTask } from '../../hooks/useMemoire';
import { addDaysKey, localDateKey } from '../../lib/memoire';
import { DateField } from '../ui/DateField';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Edit one task: title, optional date (picked, or a shortcut), optional
// time, delete. Dates are "YYYY-MM-DD" keys, '' for none (Mel, 2026-09-27:
// Android's own pickers instead of typing JJ/MM).
export function TaskSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const saveTask = useSaveTask();
  const deleteTask = useDeleteTask();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDate(task.dueDate ?? '');
      setTime(task.dueTime ?? '');
      setError(null);
    }
  }, [task]);

  const today = localDateKey(new Date());

  function save(): void {
    if (!task) {
      return;
    }
    const trimmed = title.trim();
    if (!trimmed) {
      setError(L().memoire.task.needTitle);
      return;
    }
    const dueDate = date || null;
    const dueTime = time || null;
    if (dueTime && !dueDate) {
      setError(L().memoire.task.timeNeedsDate);
      return;
    }
    // Optimistic (queued while the PC is away); a refusal is reported by the hook.
    saveTask.mutate({ id: task.id, input: { title: trimmed, dueDate, dueTime, done: task.done } });
    onClose();
  }

  function remove(): void {
    if (!task) {
      return;
    }
    Alert.alert(L().memoire.task.deleteTitle, task.title, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deleteTask.mutate(task.id);
          onClose();
        },
      },
    ]);
  }

  function shortcut(label: string, value: string | null) {
    return (
      <Pressable
        accessibilityRole="button"
        style={[styles.chip, { borderColor: theme.colors.borderHairline }]}
        onPress={() => {
          setDate(value ?? '');
          if (!value) setTime('');
        }}
      >
        <Text style={[styles.chipText, { color: theme.colors.inkPrimary }]}>{label}</Text>
      </Pressable>
    );
  }

  const inputStyle = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];

  return (
    <KeyboardModal visible={task !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().memoire.task.title}</Text>
        <TextField
          value={title}
          onChangeText={setTitle}
          accessibilityLabel={L().memoire.task.titleField}
          placeholder={L().memoire.task.titleField}
          placeholderTextColor={theme.colors.inkDisabled}
          style={inputStyle}
        />
        <View style={styles.row}>
          {shortcut(L().memoire.task.today, today)}
          {shortcut(L().memoire.task.tomorrow, addDaysKey(today, 1))}
          {shortcut(L().memoire.task.noDate, null)}
        </View>
        <View style={styles.row}>
          <View style={styles.field}>
            <DateField
              label={L().memoire.task.date}
              value={date}
              onChange={setDate}
              optional
              placeholder={L().memoire.task.noDate}
            />
          </View>
          <View style={styles.field}>
            <DateField
              label={L().memoire.task.time}
              mode="time"
              value={time}
              onChange={setTime}
              optional
              placeholder="—"
            />
          </View>
        </View>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().memoire.task.reminder}</Text>
        {error ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: theme.colors.accent }]}
          onPress={save}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.delete} onPress={remove}>
          <Text style={[styles.deleteText, { color: theme.colors.danger }]}>{L().common.delete}</Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 9999,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
  },
  field: {
    flex: 1,
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  hint: {
    fontSize: 13,
  },
  error: {
    fontSize: 13,
  },
  save: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveText: {
    fontSize: 16,
    fontWeight: '600',
  },
  delete: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
