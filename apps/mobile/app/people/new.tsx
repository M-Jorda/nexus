import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCreatePerson, usePerson, useUpdatePerson } from '../../src/hooks/usePeople';
import { DismissKeyboardView } from '../../src/components/ui/DismissKeyboardView';
import { useTheme } from '../../src/theme/useTheme';
import { LinksEditor, cleanLinks, toEditableLinks, type EditableLink } from '../../src/components/people/LinksEditor';
import { L } from '../../src/i18n';

export default function NewPersonScreen() {
  const router = useRouter();
  const theme = useTheme();
  // Optional `?personId=` turns this into an edit screen for that Person —
  // same single-screen create/edit split as EventFormModal.tsx, instead of a
  // second copy-pasted form (Story 11.5 review: mobile previously had no
  // Person-edit affordance at all).
  const params = useLocalSearchParams<{ personId?: string | string[] }>();
  const personId = (Array.isArray(params.personId) ? params.personId[0] : params.personId) ?? '';
  const isEditing = personId.length > 0;

  const { data: existingPerson } = usePerson(personId);
  const createPerson = useCreatePerson();
  const updatePerson = useUpdatePerson();
  const isSubmitting = isEditing ? updatePerson.isPending : createPerson.isPending;

  const [name, setName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [relationType, setRelationType] = useState('');
  const [note, setNote] = useState('');
  const [links, setLinks] = useState<EditableLink[]>([]);

  useEffect(() => {
    if (!existingPerson) {
      return;
    }
    setName(existingPerson.name);
    setPhotoUrl(existingPerson.photoUrl ?? '');
    setRelationType(existingPerson.relationType ?? '');
    setNote(existingPerson.note ?? '');
    setLinks(toEditableLinks(existingPerson.links));
  }, [existingPerson]);

  async function onSave(): Promise<void> {
    const trimmedName = name.trim();
    if (isSubmitting || trimmedName.length === 0) {
      return;
    }
    const input = {
      name: trimmedName,
      photoUrl: photoUrl.trim() || undefined,
      relationType: relationType.trim() || undefined,
      note: note.trim() || undefined,
      links: cleanLinks(links),
    };
    try {
      if (isEditing) {
        await updatePerson.mutateAsync({ id: personId, ...input });
      } else {
        await createPerson.mutateAsync(input);
      }
      router.back();
    } catch {
      Alert.alert(L().common.error, L().memoire.people.saveFailed);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: isEditing ? L().memoire.people.editTitle : L().memoire.people.newTitle }} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <DismissKeyboardView>
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.people.name}</Text>
          <TextField
            autoFocus={!isEditing}
            value={name}
            onChangeText={setName}
            maxLength={200}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.people.photo}</Text>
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

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.people.relation}</Text>
          <TextField
            value={relationType}
            onChangeText={setRelationType}
            maxLength={100}
            placeholder={L().memoire.people.relationPlaceholder}
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.people.linksTitle}</Text>
          <LinksEditor links={links} onChange={setLinks} />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.people.note}</Text>
          <TextField
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={10000}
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

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting || name.trim().length === 0}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (isSubmitting || name.trim().length === 0) && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {isSubmitting ? L().common.saving : L().common.save}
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
  saveButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontWeight: '500',
  },
});
