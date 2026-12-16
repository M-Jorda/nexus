import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WorkoutLog } from '@nexus/types';
import { trainingErrorMessage } from './trainingErrors';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { DateField } from '../ui/DateField';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

interface WorkoutTimes {
  date: string;
  startedAt: Date | null;
  endedAt: Date | null;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function timeText(iso: string | null): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Date + start/end of a session, picked from Android's dialogs (Mel,
// 2026-09-27). An end before the start is taken as the next day (a session
// past midnight).
export function WorkoutTimesSheet({
  workout,
  open,
  onClose,
  onSave,
}: {
  workout: WorkoutLog;
  open: boolean;
  onClose: () => void;
  onSave: (times: WorkoutTimes) => Promise<void>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(workout.date);
      setStart(timeText(workout.startedAt));
      setEnd(timeText(workout.endedAt));
      setError(null);
    }
  }, [open, workout]);

  async function save(): Promise<void> {
    const dateKey = date;
    const hm = (text: string) => (text ? (text.split(':').map(Number) as [number, number]) : null);
    const startTime = hm(start);
    const endTime = hm(end);
    if (!dateKey) {
      setError(L().sport.times.pickDate);
      return;
    }
    if (endTime && !startTime) {
      setError(L().sport.times.startFirst);
      return;
    }
    const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
    const startedAt = startTime ? new Date(y, m - 1, d, startTime[0], startTime[1]) : null;
    let endedAt = endTime ? new Date(y, m - 1, d, endTime[0], endTime[1]) : null;
    if (startedAt && endedAt && endedAt.getTime() < startedAt.getTime()) {
      endedAt = new Date(endedAt.getTime() + 24 * 3600 * 1000);
    }
    try {
      await onSave({ date: dateKey, startedAt, endedAt });
    } catch (err) {
      setError(trainingErrorMessage(err));
    }
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().sport.times.title}</Text>
        <DateField
          label={L().sport.times.date}
          value={date}
          onChange={(value) => {
            setDate(value);
            setError(null);
          }}
        />
        <View style={styles.row}>
          <View style={styles.inRow}>
            <DateField
              label={L().sport.times.start}
              mode="time"
              value={start}
              onChange={(value) => {
                setStart(value);
                setError(null);
              }}
              optional
            />
          </View>
          <View style={styles.inRow}>
            <DateField
              label={L().sport.times.end}
              mode="time"
              value={end}
              onChange={(value) => {
                setEnd(value);
                setError(null);
              }}
              optional
            />
          </View>
        </View>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().sport.times.doneHint}</Text>
        {error ? (
          <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.colors.danger }]}>
            {error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.save, { backgroundColor: theme.colors.accent }]}
          onPress={() => void save()}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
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
    gap: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  inRow: {
    flex: 1,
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
});
