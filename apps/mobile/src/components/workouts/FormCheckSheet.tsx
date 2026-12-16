import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WorkoutExercise } from '@nexus/types';
import { KeyboardModal } from '../ui/Keyboard';
import { isDeviceOnline } from '../../offline/network-monitor';
import { cameraTip, CLIP_SEC, forgetVideo, pickSetVideo, type Clip, type PickedVideo } from '../../training/form-check';
import { startFormCheck } from '../../training/form-check-jobs';
import { ClipPicker } from './ClipPicker';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-24 — a set filmed (or picked from the gallery) and watched by
// Gemini: what's good, what's wrong and when, what could be better
// (training/form-check.ts). Only on demand, never on its own. A video longer
// than CLIP_SEC goes through ClipPicker first: the passage to watch.
// Mel, 2026-11-03: then it goes to the background queue (form-check-jobs.ts)
// — the sheet says so and closes; the verdict comes as a notification and on
// the Accueil, at /form-check/<id>.
type Step =
  | { kind: 'intro' }
  | { kind: 'clip'; video: PickedVideo }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'error'; message: string };

export function FormCheckSheet({ entry, onClose }: { entry: WorkoutExercise | null; onClose: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>({ kind: 'intro' });
  // Filmed, its passage not picked yet: deleted if the sheet closes.
  const pending = useRef<PickedVideo | null>(null);

  useEffect(() => {
    setStep({ kind: 'intro' });
    if (pending.current) forgetVideo(pending.current);
    pending.current = null;
  }, [entry?.id]);

  async function run(source: 'camera' | 'gallery'): Promise<void> {
    if (!entry) return;
    if (!isDeviceOnline()) {
      setStep({ kind: 'error', message: L().sport.formCheck.offline });
      return;
    }
    const video = await pickSetVideo(source);
    if (!video) return;
    if (video.durationSec !== null && video.durationSec <= CLIP_SEC) {
      await analyze(video, null);
      return;
    }
    pending.current = video;
    setStep({ kind: 'clip', video });
  }

  function cancelClip(video: PickedVideo): void {
    pending.current = null;
    forgetVideo(video);
    setStep({ kind: 'intro' });
  }

  async function analyze(video: PickedVideo, clip: Clip | null): Promise<void> {
    if (!entry) return;
    pending.current = null;
    setStep({ kind: 'sending' });
    try {
      await startFormCheck({ video, clip, exercise: entry.exercise, sets: entry.sets });
      setStep({ kind: 'sent' });
    } catch {
      forgetVideo(video);
      setStep({ kind: 'error', message: L().sport.formCheck.sendFailed });
    }
  }

  const colors = theme.colors;
  return (
    <KeyboardModal visible={entry !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.scrim }]}
        accessibilityRole="button"
        accessibilityLabel={L().common.close}
        onPress={onClose}
      />
      <View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surfaceRaised,
            paddingBottom: insets.bottom + 16,
            borderColor: colors.borderHairline,
          },
        ]}
      >
        <Text style={[styles.title, { color: colors.inkPrimary }]} numberOfLines={1}>
          {L().sport.formCheck.title(entry?.exercise.name ?? '')}
        </Text>

        {step.kind === 'intro' ? (
          <>
            <Text style={[styles.hint, { color: colors.inkSecondary }]}>
              {L().sport.formCheck.intro}
            </Text>
            <View style={[styles.tip, { borderColor: colors.borderHairline }]}>
              <Text style={[styles.tipLabel, { color: colors.inkSecondary }]}>{L().sport.formCheck.where}</Text>
              <Text style={[styles.body, { color: colors.inkPrimary }]}>
                {entry ? cameraTip(entry.exercise.name) : ''}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              style={[styles.primary, { backgroundColor: colors.accent }]}
              onPress={() => void run('camera')}
            >
              <Text style={[styles.primaryText, { color: colors.accentForeground }]}>{L().sport.formCheck.film}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.item} onPress={() => void run('gallery')}>
              <Text style={[styles.itemText, { color: colors.accentText }]}>{L().sport.formCheck.gallery}</Text>
            </Pressable>
          </>
        ) : null}

        {step.kind === 'clip' ? (
          <ClipPicker
            video={step.video}
            onConfirm={(clip) => void analyze(step.video, clip)}
            onCancel={() => cancelClip(step.video)}
          />
        ) : null}

        {step.kind === 'sending' ? (
          <View style={styles.working}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[styles.body, { color: colors.inkSecondary }]}>{L().sport.formCheck.sending}</Text>
          </View>
        ) : null}

        {step.kind === 'sent' ? (
          <>
            <Text style={[styles.sentTitle, { color: colors.inkPrimary }]}>{L().sport.formCheck.sent}</Text>
            <Text style={[styles.body, { color: colors.inkPrimary }]}>
              {L().sport.formCheck.sentBody}
            </Text>
            <Text style={[styles.hint, { color: colors.inkSecondary }]}>
              {L().sport.formCheck.keepOpen}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.primary, { backgroundColor: colors.accent }]}
              onPress={onClose}
            >
              <Text style={[styles.primaryText, { color: colors.accentForeground }]}>{L().sport.formCheck.continue}</Text>
            </Pressable>
          </>
        ) : null}

        {step.kind === 'error' ? (
          <>
            <Text style={[styles.body, { color: colors.danger }]}>{step.message}</Text>
            <Pressable accessibilityRole="button" style={styles.item} onPress={() => setStep({ kind: 'intro' })}>
              <Text style={[styles.itemText, { color: colors.accentText }]}>{L().common.retry}</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </KeyboardModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: '600' },
  sentTitle: { fontSize: 20, fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  tip: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  tipLabel: { fontSize: 12, fontWeight: '500', letterSpacing: 0.5 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  item: { minHeight: 48, justifyContent: 'center' },
  itemText: { fontSize: 16, fontWeight: '500' },
  primary: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600' },
});
