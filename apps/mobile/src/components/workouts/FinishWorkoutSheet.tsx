import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatElapsed } from '../../lib/training-format';
import { trainingErrorMessage } from './trainingErrors';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

const EFFORTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const sorenessLabels = (): readonly string[] => L().sport.finish.soreness;

interface SessionInfoInput {
  perceivedEffort: number | null;
  note: string | null;
  // Only in edit mode (felt the day after).
  soreness?: number | null;
  sorenessNote?: string | null;
}

// DL-UX-15 finish sheet: duration (from the stopwatch), effort 1–10 and a
// note, all optional — "Enregistrer" in one tap.
export function FinishWorkoutSheet({
  open,
  mode = 'finish',
  initialEffort = null,
  initialNote = null,
  initialSoreness = null,
  initialSorenessNote = null,
  elapsedSeconds,
  onClose,
  onSave,
}: {
  open: boolean;
  // 'edit': change effort / note of a session afterwards.
  mode?: 'finish' | 'edit';
  initialEffort?: number | null;
  initialNote?: string | null;
  initialSoreness?: number | null;
  initialSorenessNote?: string | null;
  elapsedSeconds: number | null;
  onClose: () => void;
  onSave: (input: SessionInfoInput) => Promise<void>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Same as the picker: KeyboardAvoidingView does nothing in a Modal on Android.
  const keyboard = useKeyboardOverlap();
  const [effort, setEffort] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [soreness, setSoreness] = useState<number | null>(null);
  const [sorenessNote, setSorenessNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    if (open) {
      setEffort(initialEffort);
      setNote(initialNote ?? '');
      setSoreness(initialSoreness);
      setSorenessNote(initialSorenessNote ?? '');
      setError(null);
    }
  }, [open, initialEffort, initialNote, initialSoreness, initialSorenessNote]);

  function reset(): void {
    setEffort(null);
    setNote('');
    setError(null);
  }

  function close(): void {
    reset();
    onClose();
  }

  async function save(): Promise<void> {
    if (saving.current) {
      return;
    }
    saving.current = true;
    try {
      await onSave({
        perceivedEffort: effort,
        note: note.trim() ? note.trim() : null,
        ...(mode === 'edit' && {
          soreness,
          sorenessNote: sorenessNote.trim() ? sorenessNote.trim() : null,
        }),
      });
      reset();
    } catch (err) {
      setError(trainingErrorMessage(err));
    } finally {
      saving.current = false;
    }
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={close}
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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {mode === 'edit' ? L().sport.finish.editTitle : L().sport.finish.title}
        </Text>
        {elapsedSeconds !== null ? (
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            {L().sport.labels.duration(formatElapsed(elapsedSeconds))}
          </Text>
        ) : null}

        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().sport.finish.effort}</Text>
        <View style={styles.efforts}>
          {EFFORTS.map((value) => {
            const selected = value === effort;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={L().sport.labels.effortOf(value)}
                style={[
                  styles.effort,
                  { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                  selected && { backgroundColor: theme.colors.accent },
                ]}
                onPress={() => setEffort(selected ? null : value)}
              >
                <Text
                  style={[
                    styles.effortText,
                    { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary },
                  ]}
                >
                  {value}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().sport.finish.note}</Text>
        <TextField
          accessibilityLabel={L().sport.finish.noteLabel}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={2000}
          placeholder={L().sport.finish.notePlaceholder}
          placeholderTextColor={theme.colors.inkDisabled}
          style={[styles.note, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
        />
        {mode === 'edit' ? (
          <>
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().sport.finish.sorenessTitle}</Text>
            <View style={styles.efforts}>
              {sorenessLabels().map((label, value) => {
                const selected = value === soreness;
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`Courbatures ${label.toLowerCase()}`}
                    style={[
                      styles.soreness,
                      { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                      selected && { backgroundColor: theme.colors.accent },
                    ]}
                    onPress={() => setSoreness(selected ? null : value)}
                  >
                    <Text
                      style={[
                        styles.effortText,
                        { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField
              accessibilityLabel={L().sport.finish.sorenessZones}
              value={sorenessNote}
              onChangeText={setSorenessNote}
              maxLength={200}
              placeholder={L().sport.more.zonesPlaceholder}
              placeholderTextColor={theme.colors.inkDisabled}
              style={[styles.zones, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
            />
          </>
        ) : null}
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
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().sport.finish.save}</Text>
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
  meta: {
    fontSize: 14,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
    marginTop: 8,
  },
  efforts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  effort: {
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soreness: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zones: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  effortText: {
    fontSize: 15,
    fontWeight: '600',
  },
  note: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    textAlignVertical: 'top',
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
