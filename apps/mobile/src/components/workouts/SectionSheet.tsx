import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { sectionIdOf, toSavedBlock, type SavedBlock, type WorkoutExercise } from '@nexus/types';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { useKeyboardOverlap } from '../ui/useKeyboardOverlap';
import * as trainingRepo from '../../offline/training-repo';
import { newId } from '../../offline/id';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { useSessionSections } from '../../hooks/useSessionSections';
import { L } from '../../i18n';
import { useTheme } from '../../theme/useTheme';

// Story 30.2 — a session's sections. `target` null: closed; '': all of them
// (choose one, add one); a section's id: what can be done with it — add an
// exercise or a saved block, keep it as a block, skip it, rename it.
export function SectionSheet({
  target,
  entries,
  skipped,
  canSkip,
  onTarget,
  onClose,
  onAddExercise,
  onImportBlock,
  onSkip,
}: {
  target: string | null;
  // The session's exercises, in the order shown.
  entries: WorkoutExercise[];
  skipped: readonly string[];
  // A running session only.
  canSkip: boolean;
  onTarget: (sectionId: string) => void;
  onClose: () => void;
  onAddExercise: (sectionId: string) => void;
  onImportBlock: (block: SavedBlock) => void;
  onSkip: (sectionId: string, skip: boolean) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOverlap();
  const texts = L().sport.sections;
  const { sections, nameOf, rename, add, blocks, saveBlock, removeBlock } = useSessionSections();
  const [blockName, setBlockName] = useState('');
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');

  useEffect(() => {
    setBlockName(target ? nameOf(target) : '');
    setName(target ? nameOf(target) : '');
    setNewName('');
    // Only when another section is opened: what is typed stays.
  }, [target]);

  const { data: catalog = [] } = useQuery({
    queryKey: [...TRAINING_KEY, 'exercises', 'all'],
    queryFn: () => trainingRepo.listExercises({ includeArchived: true }),
    enabled: !!target,
  });
  const exerciseName = (id: string) =>
    catalog.find((exercise) => exercise.id === id)?.name ?? L().sport.savedSupersets.unknownExercise;

  const own = target ? entries.filter((entry) => sectionIdOf(entry) === target) : [];
  const saved = blocks.filter((block) => block.section === target);
  const isSkipped = !!target && skipped.includes(target);

  function keep(): void {
    if (!target || !blockName.trim() || own.length === 0) return;
    const block = toSavedBlock(own, target, blockName, newId());
    saveBlock(block);
    Alert.alert(nameOf(target), texts.saved(block.name));
  }

  function confirmRemove(block: SavedBlock): void {
    Alert.alert(block.name, texts.deleteBlock, [
      { text: L().common.cancel, style: 'cancel' },
      { text: L().common.delete, style: 'destructive', onPress: () => removeBlock(block.id) },
    ]);
  }

  const button = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[styles.button, { borderColor: theme.colors.borderHairline }, disabled && styles.disabled]}
      onPress={onPress}
    >
      <Text style={[styles.buttonText, { color: theme.colors.accentText }]}>{label}</Text>
    </Pressable>
  );

  const label = (text: string) => <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{text}</Text>;

  const field = (value: string, onChange: (text: string) => void, placeholder: string, onSubmit: () => void) => (
    <TextField
      accessibilityLabel={placeholder}
      value={value}
      onChangeText={onChange}
      maxLength={placeholder === texts.blockName ? 80 : 40}
      placeholder={placeholder}
      placeholderTextColor={theme.colors.inkDisabled}
      returnKeyType="done"
      onSubmitEditing={onSubmit}
      style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
    />
  );

  function addNew(): void {
    if (!newName.trim()) return;
    add(newName);
    setNewName('');
  }

  return (
    <KeyboardModal visible={target !== null} transparent animationType="slide" onRequestClose={onClose}>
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
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{target ? nameOf(target) : texts.title}</Text>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!target ? (
            <>
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{texts.hint}</Text>
              {sections.map((section) => {
                const count = entries.filter((entry) => sectionIdOf(entry) === section.id).length;
                return (
                  <Pressable
                    key={section.id}
                    accessibilityRole="button"
                    style={[styles.item, styles.row, { borderColor: theme.colors.borderHairline }]}
                    onPress={() => onTarget(section.id)}
                  >
                    <Text style={[styles.itemName, styles.flex, { color: theme.colors.inkPrimary }]}>
                      {nameOf(section.id)}
                    </Text>
                    <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                      {count > 0 ? texts.summary(count) : ''} ›
                    </Text>
                  </Pressable>
                );
              })}
              {label(texts.newSection)}
              {field(newName, setNewName, texts.newName, addNew)}
              {button(texts.add, addNew, !newName.trim())}
            </>
          ) : (
            <>
              {button(texts.addExercise, () => onAddExercise(target))}

              {label(texts.blocks)}
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                {saved.length === 0 ? texts.noBlock : texts.blocksHint}
              </Text>
              {saved.map((block) => (
                <Pressable
                  key={block.id}
                  accessibilityRole="button"
                  style={[styles.item, { borderColor: theme.colors.borderHairline }]}
                  onPress={() => onImportBlock(block)}
                  onLongPress={() => confirmRemove(block)}
                >
                  <Text style={[styles.itemName, { color: theme.colors.inkPrimary }]}>{block.name}</Text>
                  <Text style={[styles.hint, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
                    {block.exercises.map((entry) => exerciseName(entry.exerciseId)).join(' + ')}
                  </Text>
                </Pressable>
              ))}

              {own.length > 0 ? (
                <>
                  {canSkip ? button(isSkipped ? texts.unskip : texts.skip, () => onSkip(target, !isSkipped)) : null}
                  {label(texts.saveBlock)}
                  {field(blockName, setBlockName, texts.blockName, keep)}
                  {button(texts.save, keep, !blockName.trim())}
                </>
              ) : null}

              {label(texts.rename)}
              {field(name, setName, texts.newName, () => rename(target, name))}
              {button(texts.renameButton, () => rename(target, name), name.trim() === nameOf(target))}
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '600' },
  body: { gap: 8 },
  hint: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5, marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  item: { minHeight: 48, borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '600' },
});
