import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Exercise, ExerciseCoachNote } from '@nexus/types';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { formatDateKey } from '../ui/DateField';
import { todayDateKey } from '../../lib/format';
import { Icon } from '../ui/Icon';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-23 — « j'aimerais pouvoir expliquer au coach certains trucs »:
// the coach advised a deload because the reps went down, but the movement had
// been made harder. What Mel explains is kept and read after every session;
// « J'ai changé le mouvement » also stops the sessions before today from being
// compared (lib/exercise-insights.ts), so the false stall goes away. No day to
// pick (Mel: « je ne me souviens plus »): comparing again from today also
// leaves out the sessions since the real change.

export function CoachNoteSheet({
  exercise,
  onClose,
  onSave,
  onRemove,
}: {
  exercise: Exercise | null;
  onClose: () => void;
  onSave: (note: ExerciseCoachNote) => Promise<void>;
  onRemove: (at: string) => Promise<void>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const [text, setText] = useState('');
  const [changed, setChanged] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    if (exercise) {
      setText('');
      setChanged(false);
    }
  }, [exercise]);

  async function save(): Promise<void> {
    if (saving.current || !text.trim()) return;
    saving.current = true;
    try {
      await onSave({
        at: new Date().toISOString(),
        text: text.trim(),
        ...(changed && { movementChangedOn: todayDateKey() }),
      });
      onClose();
    } finally {
      saving.current = false;
    }
  }

  const notes = exercise?.coachNotes ?? [];
  return (
    <KeyboardModal visible={exercise !== null} transparent animationType="slide" onRequestClose={onClose}>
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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
          {L().sport.coachNote.title(exercise?.name ?? '')}
        </Text>
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
          {L().sport.coachNote.hint}
        </Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {notes.map((note) => (
            <View key={note.at} style={[styles.note, { borderColor: theme.colors.borderHairline }]}>
              <View style={styles.noteText}>
                <Text style={[styles.noteBody, { color: theme.colors.inkPrimary }]}>{note.text}</Text>
                <Text style={[styles.noteMeta, { color: theme.colors.inkSecondary }]}>
                  {formatDateKey(note.at.slice(0, 10))}
                  {note.movementChangedOn ? L().sport.coachNote.movementChanged : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().sport.more.removeNote(note.text)}
                hitSlop={8}
                onPress={() => void onRemove(note.at)}
              >
                <Text style={[styles.remove, { color: theme.colors.inkSecondary }]}>{L().sport.coachNote.remove}</Text>
              </Pressable>
            </View>
          ))}

          {/* Mel, 2026-10-23 — « possibilité de dire que c'est équilibré ». */}
          {!text ? (
            <Pressable
              accessibilityRole="button"
              style={[styles.quick, { borderColor: theme.colors.borderHairline }]}
              onPress={() => setText(L().sport.coachNote.balanced)}
            >
              <Text style={[styles.quickText, { color: theme.colors.accentText }]}>{L().sport.coachNote.balanced}</Text>
            </Pressable>
          ) : null}
          <TextField
            accessibilityLabel={L().sport.coachNote.label}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={400}
            placeholder={L().sport.coachNote.placeholder}
            placeholderTextColor={theme.colors.inkDisabled}
            style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: changed }}
            style={styles.check}
            onPress={() => setChanged((value) => !value)}
          >
            <Icon
              name={changed ? 'checkSquare' : 'square'}
              size={22}
              color={changed ? theme.colors.accent : theme.colors.inkSecondary}
            />
            <View style={styles.checkText}>
              <Text style={[styles.checkLabel, { color: theme.colors.inkPrimary }]}>
                {L().sport.coachNote.changed}
              </Text>
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                {L().sport.coachNote.changedHint}
              </Text>
            </View>
          </Pressable>
        </ScrollView>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !text.trim() }}
          disabled={!text.trim()}
          style={[styles.save, { backgroundColor: theme.colors.accent }, !text.trim() && styles.disabled]}
          onPress={() => void save()}
        >
          <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().sport.coachNote.send}</Text>
        </Pressable>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
  },
  title: { fontSize: 18, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  scroll: { flexGrow: 0 },
  body: { gap: 10, paddingVertical: 4 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
  noteText: { flex: 1, gap: 2 },
  noteBody: { fontSize: 14, lineHeight: 19 },
  noteMeta: { fontSize: 12 },
  remove: { fontSize: 13, fontWeight: '600' },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  quick: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  quickText: { fontSize: 14, fontWeight: '500' },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 48, paddingVertical: 4 },
  checkText: { flex: 1, gap: 2 },
  checkLabel: { fontSize: 15 },
  save: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  saveText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.4 },
});
