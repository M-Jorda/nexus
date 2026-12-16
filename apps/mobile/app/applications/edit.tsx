import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { ApplicationStatus } from '@nexus/types';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { formStyles as styles } from '../../src/components/memoire/formStyles';
import { DateField } from '../../src/components/ui/DateField';
import { todayDateKey } from '../../src/lib/format';
import { useApplication, useSaveApplication } from '../../src/hooks/useMemoire';
import { STATUS_OPTIONS } from '../../src/lib/applications';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// New or edited job application (Story 18.3, FR-37).
export default function ApplicationEditScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: application } = useApplication(id ?? '');
  const saveApplication = useSaveApplication();
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('applied');
  const [appliedAt, setAppliedAt] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (application) {
      setCompany(application.company);
      setRole(application.role ?? '');
      setStatus(application.status);
      setAppliedAt(application.appliedAt ?? '');
      setNotes(application.notes ?? '');
    }
  }, [application]);

  function save(): void {
    if (!company.trim()) {
      setError(L().cap.applications.companyNeeded);
      return;
    }
    // Picked, never typed (Mel, 2026-09-27): already a "YYYY-MM-DD" key.
    const date = appliedAt || null;
    saveApplication.mutate(
      {
        ...(id ? { id } : {}),
        input: {
          company: company.trim(),
          role: role.trim() || null,
          status,
          appliedAt: date,
          notes: notes.trim() || null,
        },
      },
      { onSuccess: () => router.back(), onError: () => setError(L().cap.applications.saveFailed) },
    );
  }

  const inputStyle = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];
  const field = (label: string, value: string, onChange: (text: string) => void, extra?: object) => (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{label}</Text>
      <TextField value={value} onChangeText={onChange} accessibilityLabel={label} style={inputStyle} {...extra} />
    </View>
  );

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: id ? L().cap.applications.editTitle : L().cap.applications.newTitle }} />
      {field(L().cap.applications.company, company, setCompany)}
      {field(L().cap.applications.role, role, setRole)}
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.applications.statusTitle}</Text>
      <SegmentedControl options={STATUS_OPTIONS} value={status} onChange={setStatus} />
      <DateField
        label={L().cap.applications.appliedDate}
        value={appliedAt}
        onChange={setAppliedAt}
        optional
        placeholder={L().cap.applications.unspecified}
        maximumDate={todayDateKey()}
      />
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.applications.notes}</Text>
        <TextField
          value={notes}
          onChangeText={setNotes}
          accessibilityLabel={L().cap.applications.notesLabel}
          multiline
          style={[...inputStyle, styles.multiline]}
        />
      </View>
      {error ? <Text style={[styles.error, { color: theme.colors.danger }]}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={saveApplication.isPending}
        style={[styles.save, { backgroundColor: theme.colors.accent }]}
        onPress={save}
      >
        <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}
