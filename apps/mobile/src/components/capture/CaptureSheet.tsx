import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSafeView } from '../ui/Keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCreateNote } from '../../hooks/useNotes';
import { saveVoiceRecording } from '../../lib/voice-note';
import { useMentionTracking } from '../../hooks/usePeople';
import { useQueryClient } from '@tanstack/react-query';
import { VoiceRecorder } from './VoiceRecorder';
import { MentionPicker } from '../people/MentionPicker';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

export function CaptureSheet({
  open,
  onClose,
  startVoice = false,
}: {
  open: boolean;
  onClose: () => void;
  // Story 15.7: opened from the compose field's mic — start dictating.
  startVoice?: boolean;
}) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [content, setContent] = useState('');
  const [voiceQueuedMessage, setVoiceQueuedMessage] = useState<string | null>(null);
  const createNote = useCreateNote();
  const mentions = useMentionTracking('note');
  // Mirrors `content` so its current value is readable after an `await`
  // resolves, independent of the stale closure `onSave` captured at call
  // time — needed to detect whether the user has since typed something new.
  const contentRef = useRef('');
  // The exact text submitted for the in-flight save, so a save that resolves
  // after the sheet was closed/reopened for a different capture doesn't
  // clobber content it no longer corresponds to.
  const submittedContentRef = useRef<string | null>(null);

  function updateContent(value: string): void {
    contentRef.current = value;
    setContent(value);
  }

  function handleClose(): void {
    submittedContentRef.current = null;
    updateContent('');
    setVoiceQueuedMessage(null);
    mentions.reset();
    onClose();
  }

  async function onSave(): Promise<void> {
    const trimmed = content.trim();
    if (createNote.isPending || trimmed.length === 0) {
      return;
    }
    submittedContentRef.current = content;
    try {
      const note = await createNote.mutateAsync(trimmed);
      mentions.createMentionsFor(note.id, trimmed);
      if (submittedContentRef.current === contentRef.current) {
        handleClose();
      }
    } catch {
      Alert.alert(L().common.error, L().notes.capture.saveFailed);
    }
  }

  // Story 3.3 AC2/AC3 — upload or queue offline, see lib/voice-note.ts.
  async function onVoiceRecorded(uri: string): Promise<void> {
    const { outcome } = await saveVoiceRecording(uri);
    queryClient.invalidateQueries({ queryKey: ['notes', 'list'] });
    // Uploaded to the PC, or transcribed by Gemini from the phone.
    if (outcome !== 'queued') {
      handleClose();
      return;
    }
    setVoiceQueuedMessage(L().notes.capture.voiceQueued);
    setTimeout(() => {
      setVoiceQueuedMessage(null);
      handleClose();
    }, 1500);
  }

  function onVoiceError(message: string): void {
    Alert.alert(L().common.error, message);
  }

  return (
    <KeyboardModal transparent animationType="slide" visible={open} onRequestClose={handleClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]} onPress={handleClose} />
      <View
        style={[
          styles.sheet,
          theme.shadow.float,
          {
            backgroundColor: theme.colors.surfaceRaised,
            borderTopWidth: 1,
            borderTopColor: theme.colors.borderHairline,
            borderTopLeftRadius: theme.rounded.lg,
            borderTopRightRadius: theme.rounded.lg,
          },
          { height: height * 0.9, paddingBottom: 24 + insets.bottom },
        ]}
      >
        <View style={styles.modeToggle}>
          {/* Static label, not a control — this sheet only ever shows Note
              content now, so there is nothing to toggle "back" to. */}
          <Text
            style={[
              styles.modeLabel,
              { color: theme.colors.inkPrimary },
              styles.modeLabelActive,
              { borderBottomColor: theme.colors.accent },
            ]}
          >
            Note
          </Text>
        </View>

        {voiceQueuedMessage ? (
          <View style={styles.voiceQueuedBanner}>
            <Text style={[styles.voiceQueuedText, { color: theme.colors.warningText }]}>{voiceQueuedMessage}</Text>
          </View>
        ) : (
          <KeyboardSafeView style={styles.noteBody}>
            <DismissKeyboardView style={styles.dismissFill}>
              <View style={styles.toolbar}>
                <VoiceRecorder
                  isOpen={open}
                  autoStart={startVoice}
                  disabled={createNote.isPending}
                  onRecorded={onVoiceRecorded}
                  onError={onVoiceError}
                />
              </View>
              <MentionPicker
                autoFocus={!startVoice}
                multiline
                maxLength={10000}
                value={content}
                onChangeText={updateContent}
                onMention={mentions.onMention}
                placeholder={L().notes.capture.placeholder}
                style={[styles.textInput, { color: theme.colors.inkPrimary }]}
              />
              <Pressable
                accessibilityRole="button"
                disabled={createNote.isPending || content.trim().length === 0}
                style={[
                  styles.saveButton,
                  { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
                  (createNote.isPending || content.trim().length === 0) && styles.saveButtonDisabled,
                ]}
                onPress={onSave}
              >
                <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
                  {createNote.isPending ? L().common.saving : L().common.save}
                </Text>
              </Pressable>
            </DismissKeyboardView>
          </KeyboardSafeView>
        )}
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  dismissFill: {
    flex: 1,
  },
  sheet: {
    padding: 24,
  },
  modeToggle: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 16,
  },
  modeLabel: {
    fontSize: 15,
    fontWeight: '500',
    paddingBottom: 4,
  },
  modeLabelActive: {
    borderBottomWidth: 2,
  },
  noteBody: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 4,
  },
  voiceQueuedBanner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  voiceQueuedText: {
    fontSize: 15,
    textAlign: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
});
