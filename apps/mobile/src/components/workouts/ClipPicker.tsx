import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { CLIP_SEC, lastClip, type Clip, type PickedVideo } from '../../training/form-check';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-10-24 — the whole set is filmed, then the passage Gemini watches
// is picked here: CLIP_SEC seconds, the last ones by default (the last reps).
// A touch on the bar puts the passage's end there; ± 2 s fine-tunes it.
const STEP_SEC = 2;

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function ClipPicker({
  video,
  onConfirm,
  onCancel,
}: {
  video: PickedVideo;
  onConfirm: (clip: Clip) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const colors = theme.colors;
  const player = useVideoPlayer(video.uri, (created) => {
    created.timeUpdateEventInterval = 0.25;
  });
  const [duration, setDuration] = useState<number | null>(video.durationSec);
  const [clip, setClip] = useState<Clip | null>(video.durationSec ? lastClip(video.durationSec) : null);
  const [now, setNow] = useState(0);
  const [barWidth, setBarWidth] = useState(0);

  // The picker didn't give the duration: the player does once it's loaded.
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay' && !duration && player.duration > 0) {
      setDuration(player.duration);
      setClip(lastClip(player.duration));
    }
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    setNow(currentTime);
    // « Revoir ce passage » stops at its end.
    if (clip && player.playing && currentTime >= clip.endSec) player.pause();
  });

  // Shows the passage's first image.
  useEffect(() => {
    if (clip && !player.playing) player.currentTime = clip.startSec;
  }, [clip, player]);

  function endAt(endSec: number): void {
    if (!duration) return;
    const length = Math.min(CLIP_SEC, duration);
    const end = Math.min(duration, Math.max(length, endSec));
    setClip({ startSec: end - length, endSec: end });
  }

  function replay(): void {
    if (!clip) return;
    player.currentTime = clip.startSec;
    player.play();
  }

  const at = (seconds: number) => (duration ? (seconds / duration) * barWidth : 0);
  return (
    <View style={styles.wrap}>
      <VideoView player={player} style={styles.video} contentFit="contain" nativeControls={false} />
      {!duration || !clip ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <Text style={[styles.hint, { color: colors.inkSecondary }]}>
            {L().sport.formCheck.clipHint(Math.round(clip.endSec - clip.startSec))}
          </Text>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel={L().sport.formCheck.clipRange(clock(clip.startSec), clock(clip.endSec))}
            onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
            onPress={(event) => barWidth && endAt((event.nativeEvent.locationX / barWidth) * duration)}
            style={[styles.bar, { backgroundColor: colors.borderHairline }]}
          >
            <View
              style={[
                styles.window,
                { left: at(clip.startSec), width: at(clip.endSec - clip.startSec), backgroundColor: colors.accent },
              ]}
            />
            <View style={[styles.head, { left: at(now), backgroundColor: colors.inkPrimary }]} />
          </Pressable>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={styles.small} onPress={() => endAt(clip.endSec - STEP_SEC)}>
              <Text style={[styles.smallText, { color: colors.accentText }]}>◀ {STEP_SEC} s</Text>
            </Pressable>
            <Text style={[styles.range, { color: colors.inkPrimary }]}>
              {clock(clip.startSec)} → {clock(clip.endSec)}
            </Text>
            <Pressable accessibilityRole="button" style={styles.small} onPress={() => endAt(clip.endSec + STEP_SEC)}>
              <Text style={[styles.smallText, { color: colors.accentText }]}>{STEP_SEC} s ▶</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" style={styles.item} onPress={replay}>
            <Text style={[styles.itemText, { color: colors.accentText }]}>{L().sport.formCheck.clipReplay}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[styles.primary, { backgroundColor: colors.accent }]}
            onPress={() => {
              player.pause();
              onConfirm(clip);
            }}
          >
            <Text style={[styles.primaryText, { color: colors.accentForeground }]}>{L().sport.formCheck.clipAnalyze}</Text>
          </Pressable>
        </>
      )}
      <Pressable accessibilityRole="button" style={styles.item} onPress={onCancel}>
        <Text style={[styles.itemText, { color: colors.inkSecondary }]}>{L().common.cancel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  video: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#000' },
  hint: { fontSize: 13, lineHeight: 18 },
  bar: { height: 36, borderRadius: 8, overflow: 'hidden', justifyContent: 'center' },
  window: { position: 'absolute', top: 0, bottom: 0, opacity: 0.6, borderRadius: 8 },
  head: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  small: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontSize: 15, fontWeight: '600' },
  range: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  item: { minHeight: 48, justifyContent: 'center' },
  itemText: { fontSize: 16, fontWeight: '500' },
  primary: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600' },
});
