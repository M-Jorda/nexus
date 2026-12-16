import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import type { SavedSuperset, WorkoutExercise } from '@nexus/types';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import * as trainingRepo from '../../offline/training-repo';
import { newId } from '../../offline/id';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { useSavedSupersets } from '../../hooks/useSavedSupersets';
import { defaultSupersetName, toSavedSuperset } from '../../lib/saved-supersets';
import { L } from '../../i18n';
import { useTheme } from '../../theme/useTheme';

// Mel, 2026-11-04 — « sauvegarder des superset, et les importer à d'autres
// séances ». Two uses of one sheet: naming a session's superset to keep it
// (`saving`), or picking a kept one to bring into the session (`onImport`).
export function SavedSupersetSheet({
  saving,
  importing,
  onImport,
  onClose,
}: {
  // The superset being saved (its entries), or null.
  saving: WorkoutExercise[] | null;
  // The list of saved ones to pick from is open.
  importing: boolean;
  onImport: (saved: SavedSuperset) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const texts = L().sport.savedSupersets;
  const saved = useSavedSupersets();
  const [name, setName] = useState('');
  const open = saving !== null || importing;

  useEffect(() => {
    if (saving) setName(defaultSupersetName(saving));
  }, [saving]);

  // Every exercise's name, archived ones too (a saved superset may hold one).
  const { data: catalog = [] } = useQuery({
    queryKey: [...TRAINING_KEY, 'exercises', 'all'],
    queryFn: () => trainingRepo.listExercises({ includeArchived: true }),
    enabled: importing,
  });
  const nameOf = (id: string) => catalog.find((exercise) => exercise.id === id)?.name ?? texts.unknownExercise;

  function save(): void {
    if (!saving || !name.trim()) return;
    const kept = toSavedSuperset(saving, name, newId());
    saved.save(kept);
    onClose();
    Alert.alert(texts.saveTitle, texts.saved(kept.name));
  }

  function confirmRemove(item: SavedSuperset): void {
    Alert.alert(item.name, texts.deleteQuestion, [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().common.delete, style: 'destructive', onPress: () => saved.remove(item.id) },
    ]);
  }

  return (
    <KeyboardModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        ref={keyboard.ref}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: theme.colors.surfaceRaised,
            paddingBottom: (keyboard.overlap > 0 ? keyboard.overlap : insets.bottom) + 16,
            borderColor: theme.colors.borderHairline,
          },
        ]}
      >
        {saving ? (
          <>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.saveTitle}</Text>
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.saveHint}</Text>
            <TextField
              accessibilityLabel={texts.name}
              value={name}
              onChangeText={setName}
              maxLength={80}
              placeholder={texts.name}
              placeholderTextColor={theme.colors.inkDisabled}
              returnKeyType="done"
              onSubmitEditing={save}
              style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !name.trim() }}
              disabled={!name.trim()}
              style={[styles.button, { backgroundColor: theme.colors.accent }, !name.trim() && styles.disabled]}
              onPress={save}
            >
              <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{texts.save}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{texts.importTitle}</Text>
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
              {saved.list.length === 0 ? texts.none : texts.importHint}
            </Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
              {saved.list.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.item,
                    { borderColor: theme.colors.borderHairline },
                    pressed && { backgroundColor: theme.colors.surfaceOverlay },
                  ]}
                  onPress={() => onImport(item)}
                  onLongPress={() => confirmRemove(item)}
                >
                  <Text style={[styles.itemName, { color: theme.colors.inkPrimary }]}>{item.name}</Text>
                  <Text style={[styles.itemMeta, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                    {item.exercises.map((entry) => nameOf(entry.exerciseId)).join(' + ')}
                  </Text>
                  <Text style={[styles.itemMeta, { color: theme.colors.inkDisabled }]}>
                    {texts.summary(
                      item.exercises.length,
                      item.exercises.reduce((sum, entry) => sum + entry.sets.length, 0),
                    )}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '80%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  scroll: { flexGrow: 0 },
  list: { gap: 8 },
  item: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  itemName: { fontSize: 16, fontWeight: '600' },
  itemMeta: { fontSize: 13 },
});
