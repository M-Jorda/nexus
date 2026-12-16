import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { FormCheckResult } from '../../src/components/workouts/FormCheckResult';
import { TRAINING_KEY } from '../../src/hooks/useTraining';
import { addExerciseCoachNote } from '../../src/offline/training-repo';
import { formCheckNote, type PickedVideo, type Clip } from '../../src/training/form-check';
import {
  deleteFormCheck,
  markFormCheckKept,
  markFormCheckSeen,
  placeInQueue,
  retryFormCheck,
  useFormChecks,
} from '../../src/training/form-check-jobs';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { formatDate } from '../../src/i18n/format';

// Mel, 2026-11-03 — a filmed set, once Gemini has watched it (from the
// notification or the Accueil's « Aujourd'hui »): the video, played at the
// passage watched, over the verdict; « Garder pour le coach » keeps its
// summary as a note the coach reads.
export default function FormCheckScreen() {
  const theme = useTheme();
  const colors = theme.colors;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useFormChecks().find((item) => item.id === id);

  useEffect(() => {
    if (job && job.status !== 'working') markFormCheckSeen(job.id);
  }, [job?.id, job?.status]);

  if (!job) {
    return (
      <View style={[styles.center, { backgroundColor: colors.surfaceBase }]}>
        <Text style={[styles.body, { color: colors.inkSecondary }]}>{L().sport.formCheck.gone}</Text>
      </View>
    );
  }

  async function keep(): Promise<void> {
    if (!job?.check) return;
    try {
      await addExerciseCoachNote(job.exerciseId, formCheckNote(job.check), { dismissCoach: false });
      markFormCheckKept(job.id);
      void queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
    } catch {
      Alert.alert('Coach', L().sport.formCheck.keepFailed);
    }
  }

  function remove(): void {
    Alert.alert(L().sport.formCheck.deleteTitle, L().sport.formCheck.deleteBody, [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().sport.formCheck.erase,
        style: 'destructive',
        onPress: () => {
          deleteFormCheck(job!.id);
          router.back();
        },
      },
    ]);
  }

  const day = formatDate(job.createdAt, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <ScrollView
      style={{ backgroundColor: colors.surfaceBase }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
    >
      <Text style={[styles.title, { color: colors.inkPrimary }]}>{job.exerciseName}</Text>
      <Text style={[styles.hint, { color: colors.inkSecondary }]}>{L().sport.formCheck.filmedOn(day)}</Text>

      <Replay video={job.video} clip={job.clip} />

      {job.status === 'working' ? (
        <View style={styles.row}>
          <ActivityIndicator color={colors.accent} />
          <View style={styles.flex}>
            <Text style={[styles.body, { color: colors.inkSecondary }]}>
              {job.waiting ? L().sport.formCheck.waiting(placeInQueue(job.id)) : L().sport.formCheck.watching}
            </Text>
            {job.retryNote ? <Text style={[styles.hint, { color: colors.inkSecondary }]}>{job.retryNote}</Text> : null}
          </View>
        </View>
      ) : null}

      {job.status === 'failed' || job.status === 'interrupted' ? (
        <>
          <Text style={[styles.body, { color: colors.danger }]}>
            {job.status === 'interrupted'
              ? L().sport.formCheck.interrupted
              : (job.error ?? L().sport.formCheck.failed)}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.primary, { backgroundColor: colors.accent }]}
            onPress={() => retryFormCheck(job.id)}
          >
            <Text style={[styles.primaryText, { color: colors.accentForeground }]}>{L().sport.formCheck.retry}</Text>
          </Pressable>
        </>
      ) : null}

      {job.check ? (
        <>
          <FormCheckResult check={job.check} />
          {job.check.readable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: job.kept }}
              disabled={job.kept}
              style={[styles.primary, { backgroundColor: colors.accent }, job.kept && styles.disabled]}
              onPress={() => void keep()}
            >
              <Text style={[styles.primaryText, { color: colors.accentForeground }]}>
                {job.kept ? L().sport.formCheck.kept : L().sport.formCheck.keep}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      <Pressable accessibilityRole="button" style={styles.item} onPress={remove}>
        <Text style={[styles.itemText, { color: colors.danger }]}>{L().sport.formCheck.eraseAll}</Text>
      </Pressable>
      <Text style={[styles.hint, { color: colors.inkSecondary }]}>
        {L().sport.formCheck.keptDays}
      </Text>
    </ScrollView>
  );
}

// The video, ready at the passage Gemini watched; « Revoir le passage » plays
// it and stops at its end.
function Replay({ video, clip }: { video: PickedVideo; clip: Clip | null }) {
  const colors = useTheme().colors;
  const { height } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const player = useVideoPlayer(video.uri, (created) => {
    created.timeUpdateEventInterval = 0.25;
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay' && clip && !player.playing) player.currentTime = clip.startSec;
    if (status === 'error') setFailed(true);
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (clip && player.playing && currentTime >= clip.endSec) player.pause();
  });

  if (failed) {
    return (
      <Text style={[styles.hint, { color: colors.inkSecondary }]}>
        {L().sport.formCheck.videoGone}
      </Text>
    );
  }
  return (
    <>
      {/* Mel, 2026-11-03 — « ne prend pas tout l'espace de l'écran »: edge to
          edge and most of the screen's height, whatever way it was filmed;
          the player's fullscreen button for a landscape set. */}
      <VideoView
        player={player}
        style={[styles.video, { height: Math.round(height * 0.6) }]}
        contentFit="contain"
        nativeControls
        fullscreenOptions={{ enable: true }}
      />
      <Pressable
        accessibilityRole="button"
        style={styles.item}
        onPress={() => {
          player.currentTime = clip?.startSec ?? 0;
          player.play();
        }}
      >
        <Text style={[styles.itemText, { color: colors.accentText }]}>
          {L().sport.formCheck.replay(!!clip)}
        </Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  flex: { flex: 1 },
  video: { marginHorizontal: -16, backgroundColor: '#000' },
  item: { minHeight: 48, justifyContent: 'center' },
  itemText: { fontSize: 16, fontWeight: '500' },
  primary: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
