import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { EventCategory } from '@nexus/types';
import { useDeleteCategory, useSaveCategory } from '../../hooks/useEvents';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Dark enough for the white text of the calendar bars.
export const CATEGORY_PALETTE = [
  '#FF6B1A',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
  '#6366F1',
  '#3B82F6',
  '#0EA5E9',
  '#14B8A6',
  '#22C55E',
  '#84CC16',
  '#EAB308',
  '#78716C',
];

// Mel, 2026-09-27 — the calendar's domains and their colours: renamed,
// recoloured, added, deleted (their events stay, without a domain).
export function CategoriesSheet({
  open,
  categories,
  onClose,
}: {
  open: boolean;
  categories: EventCategory[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState<{ id?: string; name: string; color: string } | null>(null);

  useEffect(() => {
    if (!open) setEditing(null);
  }, [open]);

  const failed = () => Alert.alert(L().common.error, L().calendrier.domains.editFailed);

  function onSave(): void {
    if (!editing || !editing.name.trim()) return;
    save.mutate({ ...editing, name: editing.name.trim() }, { onSuccess: () => setEditing(null), onError: failed });
  }

  function onDelete(category: { id: string; name: string }): void {
    Alert.alert(L().calendrier.domains.deleteTitle(category.name), L().calendrier.domains.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => remove.mutate(category.id, { onSuccess: () => setEditing(null), onError: failed }),
      },
    ]);
  }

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
        <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().calendrier.domains.title}</Text>
          {categories.map((category) => (
            <Pressable
              key={category.id}
              accessibilityRole="button"
              accessibilityLabel={`Modifier ${category.name}`}
              style={[styles.row, { borderBottomColor: theme.colors.borderHairline }]}
              onPress={() => setEditing({ id: category.id, name: category.name, color: category.color })}
            >
              <View style={[styles.swatch, { backgroundColor: category.color }]} />
              <Text style={[styles.name, { color: theme.colors.inkPrimary }]}>{category.name}</Text>
              <Icon name="edit" size={16} color={theme.colors.inkSecondary} />
            </Pressable>
          ))}

          {editing ? (
            <View style={styles.editor}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                {editing.id ? L().calendrier.domains.editTitle : L().calendrier.domains.newTitle}
              </Text>
              <TextField
                value={editing.name}
                onChangeText={(name) => setEditing({ ...editing, name })}
                placeholder={L().socle.hints.categoryPlaceholder}
                placeholderTextColor={theme.colors.inkDisabled}
                accessibilityLabel={L().calendrier.domains.nameLabel}
                maxLength={50}
                autoFocus={!editing.id}
                style={[
                  styles.input,
                  {
                    borderColor: theme.colors.borderHairline,
                    borderRadius: theme.rounded.md,
                    color: theme.colors.inkPrimary,
                  },
                ]}
              />
              <View style={styles.palette} accessibilityRole="radiogroup">
                {CATEGORY_PALETTE.map((color) => {
                  const selected = color === editing.color;
                  return (
                    <Pressable
                      key={color}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Couleur ${color}`}
                      onPress={() => setEditing({ ...editing, color })}
                      style={[
                        styles.color,
                        { backgroundColor: color },
                        selected && { borderColor: theme.colors.inkPrimary, borderWidth: 3 },
                      ]}
                    />
                  );
                })}
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!editing.name.trim() || save.isPending}
                style={[
                  styles.save,
                  { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
                  (!editing.name.trim() || save.isPending) && styles.disabled,
                ]}
                onPress={onSave}
              >
                <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>
                  {save.isPending ? L().common.saving : L().common.save}
                </Text>
              </Pressable>
              {editing.id ? (
                <Pressable
                  accessibilityRole="button"
                  style={styles.delete}
                  onPress={() => onDelete({ id: editing.id!, name: editing.name })}
                >
                  <Text style={[styles.deleteText, { color: theme.colors.danger }]}>
                    {L().calendrier.domains.delete}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              style={styles.add}
              onPress={() => setEditing({ name: '', color: CATEGORY_PALETTE[0]! })}
            >
              <Icon name="plus" size={18} color={theme.colors.accentText} />
              <Text style={[styles.addText, { color: theme.colors.accentText }]}>
                {L().calendrier.domains.newTitle}
              </Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: { padding: 24, paddingBottom: 40, maxHeight: '85%' },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  swatch: { width: 20, height: 20, borderRadius: 10 },
  name: { flex: 1, fontSize: 15 },
  editor: { marginTop: 16 },
  label: { fontSize: 13, marginBottom: 6 },
  input: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 12 },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  color: { width: 36, height: 36, borderRadius: 18, borderWidth: 0, borderColor: 'transparent' },
  save: { paddingVertical: 12, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  saveText: { fontWeight: '500' },
  delete: { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  deleteText: { fontWeight: '500' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginTop: 8 },
  addText: { fontSize: 15, fontWeight: '600' },
});
