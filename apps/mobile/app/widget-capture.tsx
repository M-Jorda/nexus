import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { KeyboardSafeView } from '../src/components/ui/Keyboard';
import { useRouter } from 'expo-router';
import { useCreateNote } from '../src/hooks/useNotes';
import { DismissKeyboardView } from '../src/components/ui/DismissKeyboardView';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Story 10.7: reached only via the capture widget's `nexus://widget-capture`
// deep link (react-native-android-widget's OPEN_URI click action — see
// src/widgets/capture-widget/CaptureWidget.tsx). Presented as `transparentModal`
// (app/_layout.tsx) so it reads as a small floating card over the home
// screen rather than the full app — but it's a normal route in the same JS
// process, so it reuses `useCreateNote()` exactly like CaptureSheet.tsx does
// (same online/offline fallback, no reimplementation).
export default function WidgetCaptureScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [content, setContent] = useState('');
  const createNote = useCreateNote();
  // Review fix: `createNote.isPending` only reflects a mutation already
  // in-flight from a *previous* render — a fast double-tap can call onSave
  // twice before React re-renders with isPending: true, firing two
  // mutateAsync calls (and two saved notes) from one save action. A ref
  // flips synchronously, closing that window.
  const isSavingRef = useRef(false);

  function close(): void {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    // Opened cold (app wasn't already running) — no screen to go back to.
    // Review fix: this screen is now reachable while logged out (see
    // app/_layout.tsx's Story 10.7 review fix comment) — a hardcoded
    // '/(tabs)' sits behind the auth guard and isn't valid in that state.
    // '/' lets Stack.Protected's own guard resolve to whichever group
    // (tabs or login) actually applies right now, instead of assuming one.
    router.replace('/');
  }

  async function onSave(): Promise<void> {
    const trimmed = content.trim();
    if (isSavingRef.current || createNote.isPending || trimmed.length === 0) {
      return;
    }
    isSavingRef.current = true;
    try {
      await createNote.mutateAsync(trimmed);
      close();
    } catch {
      Alert.alert(L().common.error, L().dictee.widget.saveFailed);
    } finally {
      isSavingRef.current = false;
    }
  }

  return (
    <KeyboardSafeView style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          // Review fix: closing (unmounting) while a save is in flight
          // orphans that mutation — a later failure would show an Alert
          // with no capture card left to retry from.
          if (!createNote.isPending) {
            close();
          }
        }}
      />
      <View style={styles.cardWrapper}>
        <DismissKeyboardView
          style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.lg }]}
        >
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().dictee.widget.title}</Text>
          <TextField
            value={content}
            onChangeText={setContent}
            multiline
            autoFocus
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
            placeholder={L().dictee.widget.placeholder}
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
      </View>
    </KeyboardSafeView>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardWrapper: {
    width: '100%',
    paddingHorizontal: 24,
  },
  card: {
    padding: 20,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 100,
    textAlignVertical: 'top',
    marginBottom: 16,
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
