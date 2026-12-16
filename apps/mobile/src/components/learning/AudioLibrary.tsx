import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAudioPlayerStatus } from 'expo-audio';
import { listAudio, type AudioSection, type AudioTrack } from '../../api/audio.api';
import {
  audioPlayer,
  download,
  loadAudioState,
  nextRate,
  playTrack,
  removeDownload,
  seek,
  skip,
  useAudioStore,
} from '../../lib/audio-player';
import { ArrangeableStack } from '../ui/ArrangeableStack';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';

// Mel, 2026-11-06 — « dans la partie learn, un onglet audio »: the player on
// top while an audio is chosen, then each section of the PC's audio folder
// (apps/api/uploads/audio), its audios in order.

export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function AudioLibrary() {
  const theme = useTheme();
  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['audio', 'library'],
    queryFn: listAudio,
  });
  const current = useAudioStore((state) => state.current);
  const texts = L().savoir.audio;
  const soft = { color: theme.colors.inkSecondary };

  useEffect(() => {
    if (data) void loadAudioState(data.flatMap((section) => section.tracks));
  }, [data]);

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      {!data ? (
        <Text style={[styles.message, soft]}>{isLoading ? texts.loading : isError ? texts.failed : ''}</Text>
      ) : data.length === 0 ? (
        <Text style={[styles.message, soft]}>{texts.empty}</Text>
      ) : (
        <ArrangeableStack
          storageKey="savoir.audio"
          gap={12}
          cards={[
            { id: 'player', name: texts.player, node: current ? <PlayerCard /> : null },
            ...data.map((section) => ({
              id: `section:${section.name ?? ''}`,
              name: section.name ?? texts.loose,
              node: <SectionCard section={section} />,
            })),
          ]}
        />
      )}
    </ScrollView>
  );
}

function PlayerCard() {
  const theme = useTheme();
  const status = useAudioPlayerStatus(audioPlayer());
  const current = useAudioStore((state) => state.current);
  const rate = useAudioStore((state) => state.rate);
  const [width, setWidth] = useState(1);
  const texts = L().savoir.audio;
  if (!current) return null;
  const duration = status.duration || 0;
  const share = duration ? Math.min(1, status.currentTime / duration) : 0;
  const waiting = !status.isLoaded || status.isBuffering;
  const round = (label: string, icon: 'back15' | 'forward30', onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={styles.round} onPress={onPress}>
      <Icon name={icon} size={26} color={theme.colors.inkPrimary} />
    </Pressable>
  );

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
        {(current.section ?? texts.player).toUpperCase()}
      </Text>
      <Text style={[styles.playerTitle, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
        {current.title}
      </Text>
      {/* Tap anywhere on the bar to go there. */}
      <Pressable
        accessibilityRole="adjustable"
        style={styles.barTouch}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width || 1)}
        onPress={(event) => duration && seek((event.nativeEvent.locationX / width) * duration)}
      >
        <View style={[styles.bar, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <View style={[styles.barFill, { width: `${share * 100}%`, backgroundColor: theme.colors.accent }]} />
        </View>
      </Pressable>
      <View style={styles.times}>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{clock(status.currentTime)}</Text>
        <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{clock(duration)}</Text>
      </View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={texts.speed}
          style={[styles.rate, { borderColor: theme.colors.borderHairline }]}
          onPress={nextRate}
        >
          <Text style={[styles.rateText, { color: theme.colors.inkPrimary }]}>{`${rate}×`}</Text>
        </Pressable>
        {round(texts.back, 'back15', () => skip(-15))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? texts.pause : texts.play}
          style={[styles.play, { backgroundColor: theme.colors.accent }]}
          onPress={() => void playTrack(current, current.section)}
        >
          {waiting && !status.playing ? (
            <ActivityIndicator color={theme.colors.accentForeground} />
          ) : (
            <Icon name={status.playing ? 'pause' : 'play'} size={28} color={theme.colors.accentForeground} />
          )}
        </Pressable>
        {round(texts.forward, 'forward30', () => skip(30))}
        <View style={styles.rate} />
      </View>
    </View>
  );
}

function SectionCard({ section }: { section: AudioSection }) {
  const theme = useTheme();
  const texts = L().savoir.audio;
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
        {(section.name ?? texts.loose).toUpperCase()}
      </Text>
      {section.tracks.map((track) => (
        <TrackRow key={track.id} track={track} section={section.name} />
      ))}
    </View>
  );
}

function TrackRow({ track, section }: { track: AudioTrack; section: string | null }) {
  const theme = useTheme();
  const texts = L().savoir.audio;
  const isCurrent = useAudioStore((state) => state.current?.id === track.id);
  const playing = useAudioPlayerStatus(audioPlayer()).playing && isCurrent;
  const position = useAudioStore((state) => state.positions[track.id]);
  const onPhone = useAudioStore((state) => !!state.downloaded[track.id]);
  const progress = useAudioStore((state) => state.progress[track.id]);
  const ink = isCurrent ? theme.colors.accentText : theme.colors.inkPrimary;

  const meta = [
    position?.duration ? clock(position.duration) : texts.size(Math.round(track.size / 1_000_000)),
    position?.done ? texts.done : position && position.at > 5 ? texts.resume(clock(position.at)) : null,
    onPhone ? texts.onPhone : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const keep = () => {
    if (onPhone) {
      Alert.alert(texts.removeTitle, texts.removeBody(track.title), [
        { text: texts.cancel, style: 'cancel' },
        { text: texts.remove, style: 'destructive', onPress: () => void removeDownload(track.id) },
      ]);
      return;
    }
    if (progress !== undefined) return;
    void download(track).then((ok) => {
      if (!ok) Alert.alert(texts.downloadFailed);
    });
  };

  return (
    <View style={[styles.row, { borderTopColor: theme.colors.borderHairline }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${playing ? texts.pause : texts.play} ${track.title}`}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
        onPress={() => void playTrack(track, section)}
      >
        <Icon name={playing ? 'pause' : 'play'} size={22} color={ink} />
        <View style={styles.rowText}>
          <Text style={[styles.trackTitle, { color: ink }]} numberOfLines={2}>
            {track.title}
          </Text>
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>{meta}</Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={onPhone ? texts.removeTitle : texts.download}
        hitSlop={8}
        style={styles.keep}
        onPress={keep}
      >
        {progress !== undefined ? (
          <Text style={[styles.meta, { color: theme.colors.accentText }]}>{`${Math.round(progress * 100)} %`}</Text>
        ) : (
          <Icon
            name={onPhone ? 'trash' : 'download'}
            size={20}
            color={onPhone ? theme.colors.inkSecondary : theme.colors.accentText}
          />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 32 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 8 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  playerTitle: { fontSize: 18, fontWeight: '700' },
  barTouch: { paddingVertical: 10 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  round: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  play: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  rate: {
    width: 56,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateText: { fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowText: { flex: 1, gap: 2 },
  trackTitle: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 13 },
  keep: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
