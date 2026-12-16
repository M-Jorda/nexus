import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { KeyboardModal } from '../ui/Keyboard';
import { KeyboardSheet } from '../ui/Keyboard';
import type { WeightLog } from '@nexus/types';
import {
  useAddWeightPhoto,
  useDeleteWeightLog,
  useDeleteWeightPhoto,
  useUpdateWeightLog,
  useWeightPhotos,
} from '../../hooks/useWeight';
import { formatCm, formatKg, parseWaistCm, parseWeightKg, todayDateKey } from '../../lib/format';
import { pickPhoto } from '../../lib/pick-photo';
import { DateField } from '../ui/DateField';
import { DismissKeyboardView } from '../ui/DismissKeyboardView';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

export function WeightLogEditModal({
  open,
  log,
  onClose,
}: {
  open: boolean;
  log: WeightLog | undefined;
  onClose: () => void;
}) {
  const theme = useTheme();
  const updateLog = useUpdateWeightLog();
  const deleteLog = useDeleteWeightLog();
  const isSubmitting = updateLog.isPending || deleteLog.isPending;

  const [input, setInput] = useState('');
  // Mel, 2026-10-04: a weigh-in entered on the wrong day can be moved.
  const [date, setDate] = useState('');
  const [waistInput, setWaistInput] = useState('');
  // Mel, 2026-10-04: this weigh-in's progress photos (an older one can get
  // its photo from the gallery).
  const { data: allPhotos } = useWeightPhotos();
  const addPhoto = useAddWeightPhoto();
  const deletePhoto = useDeleteWeightPhoto();
  const photos = (allPhotos ?? []).filter((photo) => log && photo.weightLogId === log.id);

  useEffect(() => {
    if (!open || !log) {
      return;
    }
    // formatKg, not toFixed(1): pre-filling a rounded value would silently
    // overwrite e.g. 78.45 with 78.5 on an unrelated save.
    setInput(formatKg(log.weightKg));
    setDate(log.date);
    setWaistInput(log.waistCm != null ? formatCm(log.waistCm) : '');
  }, [open, log]);

  // Same bound as the create form / server schema (max 500) — see
  // sante.tsx::PoidsSegment's onSubmit comment for the rationale.
  const parsed = parseWeightKg(input);
  const waist = parseWaistCm(waistInput);
  const isValid = parsed !== null && waist !== undefined;

  async function onSave(): Promise<void> {
    if (!log || isSubmitting || parsed === null || waist === undefined) {
      return;
    }
    try {
      await updateLog.mutateAsync({ id: log.id, date: date || log.date, weightKg: parsed, waistCm: waist });
      onClose();
    } catch {
      Alert.alert(L().common.error, L().common.editFailed);
    }
  }

  function onDelete(): void {
    if (!log || isSubmitting) {
      return;
    }
    Alert.alert(L().poids.edit.deleteAsk, L().common.irreversible, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().common.delete,
        style: 'destructive',
        onPress: () => {
          deleteLog.mutate(log.id, {
            onSuccess: onClose,
            onError: () => {
              Alert.alert(L().common.error, L().common.deleteFailed);
            },
          });
        },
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
        <DismissKeyboardView>
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{L().poids.edit.title}</Text>

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().poids.weightKgLabel()}</Text>
          <TextField
            value={input}
            onChangeText={setInput}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              {
                borderColor: theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
            autoFocus
          />

          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().poids.waistLabel}</Text>
          <TextField
            value={waistInput}
            onChangeText={setWaistInput}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              {
                borderColor: waist === undefined ? theme.colors.danger : theme.colors.borderHairline,
                borderRadius: theme.rounded.md,
                color: theme.colors.inkPrimary,
              },
            ]}
          />

          <DateField label={L().poids.edit.date} value={date} onChange={setDate} maximumDate={todayDateKey()} />

          <View style={styles.photos}>
            {photos.map((photo) => (
              <Pressable
                key={photo.id}
                accessibilityRole="button"
                accessibilityLabel={L().poids.edit.deletePhoto}
                onPress={() =>
                  Alert.alert(L().poids.edit.deletePhotoAsk, undefined, [
                    { text: L().common.cancel, style: 'cancel' },
                    { text: L().common.delete, style: 'destructive', onPress: () => deletePhoto.mutate(photo.id) },
                  ])
                }
              >
                <Image source={{ uri: photo.uri }} style={[styles.thumb, { borderRadius: theme.rounded.md }]} />
                <Text
                  style={[
                    styles.thumbRemove,
                    { color: theme.colors.inkPrimary, backgroundColor: theme.colors.surfaceOverlay },
                  ]}
                >
                  ✕
                </Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              style={[
                styles.thumb,
                styles.addThumb,
                { borderColor: theme.colors.borderHairline, borderRadius: theme.rounded.md },
              ]}
              onPress={() =>
                void pickPhoto(undefined, { crop: true }).then((uri) => {
                  if (uri && log) {
                    addPhoto.mutate(
                      { date: date || log.date, weightLogId: log.id, sourceUri: uri },
                      { onError: () => Alert.alert(L().poids.edit.photo, L().poids.edit.photoFailed) },
                    );
                  }
                })
              }
            >
              <Text style={{ color: theme.colors.accentText }}>{L().poids.edit.addPhoto}</Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting || !isValid}
            style={[
              styles.saveButton,
              { backgroundColor: theme.colors.accent, borderRadius: theme.rounded.md },
              (isSubmitting || !isValid) && styles.saveButtonDisabled,
            ]}
            onPress={onSave}
          >
            <Text style={[styles.saveButtonText, { color: theme.colors.accentForeground }]}>
              {updateLog.isPending ? L().common.saving : L().common.save}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            style={[styles.deleteButton, { borderRadius: theme.rounded.md }]}
            onPress={onDelete}
          >
            <Text style={[styles.deleteButtonText, { color: theme.colors.danger }]}>
              {deleteLog.isPending ? L().common.deleting : L().common.delete}
            </Text>
          </Pressable>
        </DismissKeyboardView>
      </KeyboardSheet>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  thumb: { width: 72, height: 96 },
  addThumb: { borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  thumbRemove: { position: 'absolute', top: 2, right: 2, paddingHorizontal: 5, borderRadius: 8, fontSize: 12 },
  backdrop: {
    flex: 1,
  },
  sheet: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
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
  deleteButton: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  deleteButtonText: {
    fontWeight: '500',
  },
});
