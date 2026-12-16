import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { ApplicationStatus } from '@nexus/types';
import { AiBadge, MemoireOffline } from '../../src/components/memoire/MemoireBits';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { EntryRow } from '../../src/components/ui/EntryRow';
import { Icon } from '../../src/components/ui/Icon';
import { DateField } from '../../src/components/ui/DateField';
import {
  useAddInterview,
  useApplication,
  useDeleteApplication,
  useRemoveInterview,
  useSaveApplication,
} from '../../src/hooks/useMemoire';
import { STATUS_OPTIONS, shortDate } from '../../src/lib/applications';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// A job application (Story 18.3, FR-37): status in one tap, interviews,
// the notions stumbled on (→ their cards), the original dictation.
export default function ApplicationDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: application, isLoading, isError } = useApplication(id ?? '');
  const saveApplication = useSaveApplication();
  const deleteApplication = useDeleteApplication();
  const addInterview = useAddInterview();
  const removeInterview = useRemoveInterview();
  const [interviewDate, setInterviewDate] = useState('');
  const [interviewNotes, setInterviewNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return null;
  }
  if (!application) {
    return isError ? <MemoireOffline /> : null;
  }
  const current = application;

  function setStatus(status: ApplicationStatus): void {
    saveApplication.mutate({
      id: current.id,
      input: {
        company: current.company,
        role: current.role,
        status,
        appliedAt: current.appliedAt,
        notes: current.notes,
      },
    });
  }

  function add(): void {
    // Picked, never typed (Mel, 2026-09-27): already a "YYYY-MM-DD" key.
    const date = interviewDate || null;
    setError(null);
    addInterview.mutate(
      { id: current.id, input: { date, notes: interviewNotes.trim() || null } },
      {
        onSuccess: () => {
          setInterviewDate('');
          setInterviewNotes('');
        },
        onError: () => setError(L().cap.applications.addFailed),
      },
    );
  }

  function confirmDelete(): void {
    Alert.alert(L().cap.applications.deleteQuestion, L().cap.applications.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().cap.applications.delete,
        style: 'destructive',
        onPress: () => deleteApplication.mutate(current.id, { onSuccess: () => router.back() }),
      },
    ]);
  }

  const inputStyle = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: current.company }} />
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{current.company}</Text>
        {current.origin === 'ai' ? <AiBadge /> : null}
      </View>
      {current.role ? <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>{current.role}</Text> : null}
      {current.appliedAt ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
          {L().cap.applications.appliedOn(shortDate(current.appliedAt))}
        </Text>
      ) : null}
      <SegmentedControl options={STATUS_OPTIONS} value={current.status} onChange={setStatus} />
      {current.notes ? <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{current.notes}</Text> : null}

      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().cap.applications.interviews}</Text>
      {current.interviews.length === 0 ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.applications.noInterview}</Text>
      ) : (
        current.interviews.map((interview) => (
          <EntryRow
            key={interview.id}
            aside={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().cap.applications.deleteInterview}
                style={styles.iconButton}
                onPress={() => removeInterview.mutate({ id: current.id, interviewId: interview.id })}
              >
                <Icon name="close" size={18} color={theme.colors.inkSecondary} />
              </Pressable>
            }
          >
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>
              {interview.date ? shortDate(interview.date) : L().cap.applications.noDate}
            </Text>
            {interview.notes ? (
              <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{interview.notes}</Text>
            ) : null}
          </EntryRow>
        ))
      )}
      <DateField
        label={L().cap.applications.interviewDate}
        value={interviewDate}
        onChange={setInterviewDate}
        optional
        placeholder={L().cap.applications.unspecified}
      />
      <View style={styles.addRow}>
        <TextField
          value={interviewNotes}
          onChangeText={setInterviewNotes}
          placeholder={L().socle.hints.notesOptional}
          placeholderTextColor={theme.colors.inkDisabled}
          accessibilityLabel={L().cap.applications.interviewNotes}
          style={[...inputStyle, styles.flex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={L().cap.applications.addInterview}
          style={styles.iconButton}
          onPress={add}
        >
          <Icon name="plus" size={20} color={theme.colors.accentText} />
        </Pressable>
      </View>
      {error ? <Text style={[styles.meta, { color: theme.colors.danger }]}>{error}</Text> : null}

      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().cap.applications.notions}</Text>
      {current.cards.length === 0 ? (
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{L().cap.applications.noNotion}</Text>
      ) : (
        current.cards.map((card) => (
          <EntryRow key={card.id} onPress={() => router.push(`/cards/${card.id}`)}>
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
              {card.title}
            </Text>
            <Text style={[styles.meta, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
              {card.body}
            </Text>
          </EntryRow>
        ))
      )}

      {current.sourceNoteId ? (
        <Pressable
          accessibilityRole="button"
          style={styles.link}
          onPress={() => router.push(`/notes/${current.sourceNoteId}`)}
        >
          <Text style={[styles.linkText, { color: theme.colors.accentText }]}>{L().cap.applications.source}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        style={[styles.button, { backgroundColor: theme.colors.accent }]}
        onPress={() => router.push(`/applications/edit?id=${current.id}`)}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().cap.applications.edit}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.link} onPress={confirmDelete}>
        <Text style={[styles.linkText, { color: theme.colors.danger }]}>{L().cap.applications.delete}</Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 20, fontWeight: '700', flexShrink: 1 },
  body: { fontSize: 15 },
  meta: { fontSize: 12 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 12 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  flex: { flex: 1 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { fontSize: 15, fontWeight: '500' },
  button: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  buttonText: { fontSize: 16, fontWeight: '600' },
});
