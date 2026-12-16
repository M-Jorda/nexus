import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { Note } from '@nexus/types';
import { useUpdateNote } from '../../hooks/useNotes';
import { useMentionTracking } from '../../hooks/usePeople';
import { MentionPicker } from '../people/MentionPicker';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Review note: deleting used to live here too, but with this modal now only
// reachable via notes/[id].tsx's "Modifier" button, delete belongs solely on
// that detail screen's own "Supprimer" button — same split as
// HabitFormModal/habits/[id].tsx, avoiding two delete affordances for one note.
export function NoteEditModal({ open, note, onClose }: { open: boolean; note: Note | undefined; onClose: () => void }) {
  const theme = useTheme();
  const [content, setContent] = useState('');
  const updateNote = useUpdateNote();
  const mentions = useMentionTracking('note');
  const isSubmitting = updateNote.isPending;

  useEffect(() => {
    if (!open) {
      return;
    }
    setContent(note?.content ?? '');
    mentions.reset();
  }, [open, note]);

  async function onSave(): Promise<void> {
    const trimmed = content.trim();
    if (!note || isSubmitting || trimmed.length === 0) {
      return;
    }
    try {
      await updateNote.mutateAsync({ id: note.id, content: trimmed });
      mentions.createMentionsFor(note.id, trimmed);
      onClose();
    } catch {
      Alert.alert(L().common.error, L().common.editFailed);
    }
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={onClose} />
      <KeyboardSheet
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderTopLeftRadius: theme.rounded.lg,
            borderTopRightRadius: theme.rounded.lg,
          },
        ]}
      >
        <DismissKeyboardView>
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().notes.capture.editNote}</Text>

          <MentionPicker
            value={content}
            onChangeText={setContent}
            onMention={mentions.onMention}
            multiline
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
            autoFocus
          />

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting || content.trim().length === 0}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (isSubmitting || content.trim().length === 0) && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {updateNote.isPending ? L().common.saving : L().common.save}
            </Text>
          </Pressable>
        </DismissKeyboardView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 16,
    minHeight: 100,
    textAlignVertical: 'top',
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
});
