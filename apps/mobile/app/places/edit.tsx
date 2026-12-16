import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { formStyles as styles } from '../../src/components/memoire/formStyles';
import { usePlace, useSavePlace } from '../../src/hooks/useMemoire';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// New or edited place (Story 17.3, FR-35).
export default function PlaceEditScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: place } = usePlace(id ?? '');
  const savePlace = useSavePlace();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (place) {
      setName(place.name);
      setAddress(place.address ?? '');
      setNote(place.note ?? '');
    }
  }, [place]);

  function save(): void {
    if (!name.trim()) {
      setError(L().memoire.places.needName);
      return;
    }
    savePlace.mutate(
      {
        ...(id ? { id } : {}),
        input: { name: name.trim(), address: address.trim() || null, note: note.trim() || null },
      },
      { onSuccess: () => router.back(), onError: () => setError(L().memoire.places.saveFailed) },
    );
  }

  const inputStyle = [styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }];

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen options={{ title: id ? L().memoire.places.editTitle : L().memoire.places.newTitle }} />
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.places.name}</Text>
        <TextField
          value={name}
          onChangeText={setName}
          accessibilityLabel={L().memoire.places.nameLabel}
          style={inputStyle}
        />
      </View>
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.places.address}</Text>
        <TextField
          value={address}
          onChangeText={setAddress}
          accessibilityLabel={L().memoire.places.addressLabel}
          style={inputStyle}
        />
      </View>
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().memoire.places.note}</Text>
        <TextField
          value={note}
          onChangeText={setNote}
          accessibilityLabel={L().memoire.places.noteLabel}
          multiline
          style={[...inputStyle, styles.multiline]}
        />
      </View>
      {error ? <Text style={[styles.error, { color: theme.colors.danger }]}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={savePlace.isPending}
        style={[styles.save, { backgroundColor: theme.colors.accent }]}
        onPress={save}
      >
        <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}
