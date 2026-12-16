import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TRAINING_KEY } from '../../hooks/useTraining';
import { photoFrom, pickPhoto } from '../../lib/pick-photo';
import {
  getExercisePhoto,
  onExercisePhotoDownloaded,
  removeExercisePhoto,
  setExercisePhoto,
} from '../../offline/exercise-photo-repo';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Story 30.4 — my own photo of an exercise. It takes the place of the
// catalogue photo inside the demonstration card (ExerciseDemo) when the
// catalogue has none; same slot, same size as a catalogue photo.
export function ExerciseOwnPhoto({ exerciseId }: { exerciseId: string }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data: photo, refetch } = useQuery({
    queryKey: [...TRAINING_KEY, 'exercise-photo', exerciseId],
    queryFn: () => getExercisePhoto(exerciseId),
    refetchOnMount: 'always',
  });
  const queryClient = useQueryClient();

  // A new phone's copy arrives from the PC in the background.
  useEffect(
    () =>
      onExercisePhotoDownloaded((downloaded) => {
        if (downloaded !== exerciseId) return;
        void queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, 'exercise-photo', exerciseId] });
      }),
    [exerciseId, queryClient],
  );

  // Not read yet, or nothing to show.
  if (photo === undefined) return null;

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch (err) {
      console.warn('Exercise photo', err);
      setFailed(true);
    } finally {
      await refetch();
      setBusy(false);
    }
  }

  const keep = (uri: Promise<string | null>) =>
    run(async () => {
      const picked = await uri;
      if (picked) await setExercisePhoto(exerciseId, picked);
    });

  function confirmRemove(): void {
    Alert.alert(L().sport.ownPhoto.removeTitle, undefined, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().sport.ownPhoto.remove,
        style: 'destructive',
        onPress: () => void run(() => removeExercisePhoto(exerciseId)),
      },
    ]);
  }

  const button = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={[styles.button, { borderColor: theme.colors.accent, borderRadius: theme.rounded.md }]}
      onPress={onPress}
    >
      <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.block}>
      {photo ? (
        <>
          <Image
            accessibilityLabel={L().sport.ownPhoto.alt}
            source={{ uri: photo.uri }}
            style={[styles.photo, { borderRadius: theme.rounded.md, backgroundColor: theme.colors.surfaceOverlay }]}
            resizeMode="contain"
          />
          <View style={styles.actions}>
            {button(
              L().sport.ownPhoto.replace,
              () => void keep(pickPhoto(L().sport.ownPhoto.replaceTitle, { crop: true })),
            )}
            {button(L().sport.ownPhoto.remove, confirmRemove)}
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          {button(L().socle.photo.camera, () => void keep(photoFrom('camera', { crop: true })))}
          {button(L().socle.photo.gallery, () => void keep(photoFrom('gallery', { crop: true })))}
        </View>
      )}
      {failed ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{L().sport.ownPhoto.failed}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  hint: { fontSize: 12 },
  // The size of one catalogue photo (ExerciseDemo: two side by side).
  photo: { width: '50%', aspectRatio: 0.85 },
  actions: { flexDirection: 'row', gap: 8 },
  button: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
