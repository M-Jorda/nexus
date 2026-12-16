import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { FIRST_NAME_MAX, isValidFirstName } from '@nexus/types';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { Stack, useRouter } from 'expo-router';
import { useMe, useUpdatePersonalInfo } from '../src/hooks/useUser';
import { TrainingProfileLink } from '../src/components/workouts/TrainingProfileLink';
import { DismissKeyboardView } from '../src/components/ui/DismissKeyboardView';
import { useTheme } from '../src/theme/useTheme';
import { DateField } from '../src/components/ui/DateField';
import { todayDateKey } from '../src/lib/format';
import { LinksEditor, cleanLinks, toEditableLinks, type EditableLink } from '../src/components/people/LinksEditor';
import { L } from '../src/i18n';
import { formatKg, parseWeightKg, toUnit } from '../src/lib/units';
import { isOn } from '../src/features';

// Same YYYY-MM-DD shape the server enforces (updatePersonalInfoSchema's
// dateOnlySchema) — validated client-side too so a typo is caught with a
// specific message instead of a round-trip 400 and a generic error alert.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_HEIGHT_CM = 300;
const MAX_TARGET_WEIGHT_KG = 500;

// A full-form save always sends every field explicitly (null clears, per
// updatePersonalInfoSchema's documented convention: undefined leaves a field
// untouched, but this screen never omits a field), so an empty box must
// become `null`, not just fail to parse into one. A *non-empty* value that
// fails to parse or falls outside the server's own bounds must block the
// save with a specific message instead of silently coercing to `null` and
// wiping out whatever was previously stored.
function parsePositiveNumberField(value: string, max: number, label: string): { value: number | null; error?: string } {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { value: null };
  }
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > max) {
    return { value: null, error: L().socle.profile.invalidNumber(label, max) };
  }
  return { value: parsed };
}

// Mel, 2026-11-04 — typed in the unit shown (kg or lb), kept in kg.
function parseTargetWeight(value: string): { value: number | null; error?: string } {
  if (value.trim().length === 0) {
    return { value: null };
  }
  const kg = parseWeightKg(value);
  return kg !== null
    ? { value: kg }
    : {
        value: null,
        error: L().socle.profile.invalidNumber(
          L().socle.profile.targetWeight,
          Math.floor(toUnit(MAX_TARGET_WEIGHT_KG)),
        ),
      };
}

function parseDateField(value: string, label: string): { value: string | null; error?: string } {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { value: null };
  }
  if (!DATE_PATTERN.test(trimmed)) {
    return { value: null, error: L().socle.profile.invalidDate(label) };
  }
  return { value: trimmed };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// Profile screen for `PersonalInfo` — completes the weight-tracking feature
// (2026-07-22 review: this data was write-only via the API with no UI
// anywhere to set or see it, targetWeightKg/targetWeightDate in particular).
// Reachable from the "Poids" tab's objective row (deliberately not from
// Settings — that screen is reachable while logged out, which this screen,
// requiring GET /users/me, is not).
export default function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { data: profile, isLoading, isError } = useMe();
  const updatePersonalInfo = useUpdatePersonalInfo();
  // A write waiting for the PC (paused) doesn't hold the form.
  const saving = updatePersonalInfo.isPending && !updatePersonalInfo.isPaused;

  const [firstName, setFirstName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [sex, setSex] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [targetWeightKg, setTargetWeightKg] = useState('');
  const [targetWeightDate, setTargetWeightDate] = useState('');
  const [note, setNote] = useState('');
  const [links, setLinks] = useState<EditableLink[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Review fix: prefill exactly once when the profile first loads, not on
  // every `profile` object change — a background refetch (staleTime expiry,
  // app refocus) firing while Mel is mid-edit would otherwise silently
  // overwrite whatever he was typing with the last-fetched server values.
  const hasPrefilledRef = useRef(false);
  useEffect(() => {
    const info = profile?.personalInfo;
    if (!info || hasPrefilledRef.current) {
      return;
    }
    hasPrefilledRef.current = true;
    setFirstName(info.firstName ?? '');
    setPhotoUrl(info.photoUrl ?? '');
    setDateOfBirth(info.dateOfBirth ?? '');
    setSex(info.sex ?? '');
    setHeightCm(info.heightCm != null ? String(info.heightCm) : '');
    setCountry(info.country ?? '');
    setCity(info.city ?? '');
    setTargetWeightKg(info.targetWeightKg != null ? formatKg(info.targetWeightKg) : '');
    setTargetWeightDate(info.targetWeightDate ?? '');
    setNote(info.note ?? '');
    setLinks(toEditableLinks(info.links));
  }, [profile]);

  function onSave(): void {
    if (saving) {
      return;
    }
    setErrorMessage(null);

    const height = parsePositiveNumberField(heightCm, MAX_HEIGHT_CM, L().socle.profile.height);
    const targetWeight = parseTargetWeight(targetWeightKg);
    const birthDate = parseDateField(dateOfBirth, L().socle.profile.birthDate);
    const targetDate = parseDateField(targetWeightDate, L().socle.profile.targetDate);
    const name = firstName.trim().replace(/ +/g, ' ');
    const nameError = name && !isValidFirstName(name) ? L().socle.profile.nameRule(FIRST_NAME_MAX) : null;
    const firstError = nameError ?? height.error ?? targetWeight.error ?? birthDate.error ?? targetDate.error;
    if (firstError) {
      setErrorMessage(firstError);
      return;
    }

    // Shown at once, sent when the PC answers (useUser.ts).
    updatePersonalInfo.mutate(
      {
        firstName: textOrNull(name),
        photoUrl: textOrNull(photoUrl),
        dateOfBirth: birthDate.value,
        sex: textOrNull(sex),
        heightCm: height.value,
        country: textOrNull(country),
        city: textOrNull(city),
        targetWeightKg: targetWeight.value,
        targetWeightDate: targetDate.value,
        note: textOrNull(note),
        links: cleanLinks(links),
      },
      { onError: () => Alert.alert(L().common.error, L().socle.profile.refused) },
    );
    router.back();
  }

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: L().common.screens.profile }} />
        <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().common.loading}</Text>
      </View>
    );
  }

  // Review fix (critical): without this, a failed fetch left the form fully
  // blank with Save still enabled — submitting would send `null` for every
  // field and wipe out a real, previously-saved profile. Block editing
  // entirely until a successful load establishes what "unchanged" means.
  if (isError || !profile) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: L().common.screens.profile }} />
        <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>{L().socle.profile.loadFailed}</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: L().common.screens.profile }} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <DismissKeyboardView>
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.photo}</Text>
          <TextField
            value={photoUrl}
            onChangeText={setPhotoUrl}
            placeholder="https://…"
            autoCapitalize="none"
            keyboardType="url"
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />
          {photoUrl ? <Image source={{ uri: photoUrl }} style={styles.photoPreview} /> : null}

          <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().socle.profile.personal}</Text>

          {/* Mel, 2026-10-08: how the coaches and the AI call you. */}
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.firstName}</Text>
          <TextField
            value={firstName}
            onChangeText={setFirstName}
            maxLength={40}
            autoCapitalize="words"
            placeholder={L().socle.profile.firstNameHint}
            placeholderTextColor={theme.colors.inkDisabled}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <DateField
            label={L().socle.profile.birthDate}
            value={dateOfBirth}
            onChange={setDateOfBirth}
            optional
            placeholder={L().socle.profile.notSet}
            maximumDate={todayDateKey()}
          />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.sex}</Text>
          <TextField
            value={sex}
            onChangeText={setSex}
            maxLength={30}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.heightCm}</Text>
          <TextField
            value={heightCm}
            onChangeText={setHeightCm}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <View style={styles.row}>
            <View style={styles.flex1}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.country}</Text>
              <TextField
                value={country}
                onChangeText={setCountry}
                maxLength={100}
                style={[
                  styles.input,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
              />
            </View>
            <View style={styles.flex1}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().socle.profile.city}</Text>
              <TextField
                value={city}
                onChangeText={setCity}
                maxLength={100}
                style={[
                  styles.input,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
              />
            </View>
          </View>

          {isOn('sport') ? (
            <>
              <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().socle.profile.sport}</Text>
              <TrainingProfileLink />
            </>
          ) : null}

          <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>
            {L().socle.profile.weightGoal}
          </Text>

          <View style={styles.row}>
            <View style={styles.flex1}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                {L().socle.profile.targetWeightKg()}
              </Text>
              <TextField
                value={targetWeightKg}
                onChangeText={setTargetWeightKg}
                keyboardType="decimal-pad"
                style={[
                  styles.input,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
              />
            </View>
            <View style={styles.flex1}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                {L().socle.profile.targetDateLabel}
              </Text>
              <TextField
                value={targetWeightDate}
                onChangeText={setTargetWeightDate}
                placeholder="2026-12-31"
                maxLength={10}
                style={[
                  styles.input,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
              />
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().socle.profile.links}</Text>
          <LinksEditor links={links} onChange={setLinks} />

          <Text style={[styles.sectionTitle, { color: theme.colors.inkSecondary }]}>{L().socle.profile.note}</Text>
          <TextField
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={10_000}
            style={[
              styles.input,
              styles.textarea,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          {errorMessage ? <Text style={[styles.errorText, { color: theme.colors.danger }]}>{errorMessage}</Text> : null}

          <Pressable
            accessibilityRole="button"
            disabled={saving}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              saving && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {saving ? L().common.saving : L().common.save}
            </Text>
          </Pressable>
        </DismissKeyboardView>
      </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaText: {
    fontSize: 15,
  },
  errorText: {
    fontSize: 13,
    marginTop: 12,
  },
  // Uppercase group title (DESIGN.md v2), as in Réglages and the Menu.
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.32,
    textTransform: 'uppercase',
    marginTop: 24,
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    padding: 12,
    fontSize: 15,
  },
  textarea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  photoPreview: {
    width: 64,
    height: 64,
    borderRadius: 32,
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 40,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
});
