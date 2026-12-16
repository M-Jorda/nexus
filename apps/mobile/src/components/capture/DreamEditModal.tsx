import { Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { Dream } from '@nexus/types';
import { useUpdateDream } from '../../hooks/useDreams';
import { DreamForm } from '../dreams/DreamForm';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Delete lives on the dream's detail screen only (same split as
// NoteEditModal / HabitFormModal): one delete affordance per dream.
export function DreamEditModal({
  open,
  dream,
  onClose,
}: {
  open: boolean;
  dream: Dream | undefined;
  onClose: () => void;
}) {
  const theme = useTheme();
  const updateDream = useUpdateDream();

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
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <DismissKeyboardView>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().notes.capture.editDream}</Text>
            <DreamForm
              initial={dream}
              resetKey={open}
              saving={updateDream.isPending}
              onSubmit={async (draft) => {
                if (!dream) return null;
                try {
                  await updateDream.mutateAsync({ id: dream.id, ...draft });
                  onClose();
                  return dream.id;
                } catch {
                  Alert.alert(L().common.error, L().common.editFailed);
                  return null;
                }
              }}
            />
          </DismissKeyboardView>
        </ScrollView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { maxHeight: '90%' },
  content: { padding: 24, paddingBottom: 40 },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
});
