import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { KeyboardSafeView } from '../src/components/ui/Keyboard';
import { useRouter } from 'expo-router';
import { useCreateEvent } from '../src/hooks/useEvents';
import { todayDateKey } from '../src/lib/format';
import { DismissKeyboardView } from '../src/components/ui/DismissKeyboardView';
import { useTheme } from '../src/theme/useTheme';
import { DateField } from '../src/components/ui/DateField';
import { L } from '../src/i18n';

// Same YYYY-MM-DD validation as EventFormModal.tsx.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Story 10.8: reached via CalendarWidget's "+ Nouvel événement" OPEN_URI
// click action (nexus://widget-new-event). Same transparentModal-card shell
// and close()/double-tap/backdrop-during-save guards as widget-capture.tsx
// (Story 10.7, review-fixed) — minimal form (title + date only), reuses
// useCreateEvent() verbatim for the same online/offline fallback.
export default function WidgetNewEventScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayDateKey());
  const createEvent = useCreateEvent();
  const isSavingRef = useRef(false);

  const canSave = title.trim().length > 0 && DATE_PATTERN.test(date);

  function close(): void {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    // Same rationale as widget-capture.tsx's close(): reachable while logged
    // out, so a hardcoded protected-group route isn't always valid — let
    // Stack.Protected's own guard resolve the destination.
    router.replace('/');
  }

  async function onSave(): Promise<void> {
    if (isSavingRef.current || createEvent.isPending || !canSave) {
      return;
    }
    isSavingRef.current = true;
    try {
      // useCreateEvent's onSuccess (useEvents.ts) already refreshes the
      // widget itself — no need to duplicate that call here.
      await createEvent.mutateAsync({ title: title.trim(), date });
      close();
    } catch {
      Alert.alert(L().common.error, L().calendrier.widget.createFailed);
    } finally {
      isSavingRef.current = false;
    }
  }

  return (
    <KeyboardSafeView style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (!createEvent.isPending) {
            close();
          }
        }}
      />
      <View style={styles.cardWrapper}>
        <DismissKeyboardView
          style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.rounded.lg }]}
        >
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().calendrier.form.newTitle}</Text>

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().calendrier.form.title}</Text>
          <TextField
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            autoFocus
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
            placeholder={L().calendrier.widget.titlePlaceholder}
          />

          <DateField label={L().calendrier.form.date} value={date} onChange={setDate} />

          <Pressable
            accessibilityRole="button"
            disabled={createEvent.isPending || !canSave}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (createEvent.isPending || !canSave) && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {createEvent.isPending ? L().common.saving : L().common.save}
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
  label: {
    fontSize: 13,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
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
