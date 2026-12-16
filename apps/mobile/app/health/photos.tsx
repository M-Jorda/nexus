import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack } from 'expo-router';
import { useWeightLogs, useWeightPhotos } from '../../src/hooks/useWeight';
import { formatKg } from '../../src/lib/format';
import { dailyWeighIns } from '../../src/lib/weight-weeks';
import { formatDateKey } from '../../src/components/ui/DateField';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { formatWeight } from '../../src/lib/units';
import { PhotoViewer, type ViewedPhoto } from '../../src/components/health/PhotoViewer';
import { Icon } from '../../src/components/ui/Icon';

const FOLDER_WIDTH = 132;
const GAP = 10;

// Mel, 2026-10-04 — the progress photos, newest first, with the day's weight;
// two touched photos show side by side (the older on the left) with the
// change between them. Mel, 2026-10-06: one folder per day, the folders
// scrolled sideways; an opened folder shows its photos to pick from.
export default function WeightPhotosScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { data: photos } = useWeightPhotos();
  const { data: logs } = useWeightLogs();
  const [selected, setSelected] = useState<string[]>([]);
  const weightOn = new Map(dailyWeighIns(logs ?? []).map((log) => [log.date, log.weightKg]));
  const newestFirst = [...(photos ?? [])].reverse();
  const days: { date: string; photos: typeof newestFirst }[] = [];
  for (const photo of newestFirst) {
    const day = days.find((item) => item.date === photo.date);
    if (day) day.photos.push(photo);
    else days.push({ date: photo.date, photos: [photo] });
  }
  days.sort((a, b) => b.date.localeCompare(a.date));
  const [openDate, setOpenDate] = useState<string | null>(null);
  // Mel, 2026-11-30: full screen — one photo, or the two compared.
  const [viewer, setViewer] = useState<{ photos: ViewedPhoto[]; footer: string | null } | null>(null);
  const opened = days.find((day) => day.date === openDate) ?? days[0];
  const large = Math.min(width * 0.62, 280);

  const compared = (photos ?? [])
    .filter((photo) => selected.includes(photo.id))
    .sort((a, b) => a.date.localeCompare(b.date));
  const [before, after] = compared;
  const gapDays = before && after ? Math.round((Date.parse(after.date) - Date.parse(before.date)) / 86_400_000) : 0;
  const beforeKg = before ? weightOn.get(before.date) : undefined;
  const afterKg = after ? weightOn.get(after.date) : undefined;
  const deltaKg = beforeKg !== undefined && afterKg !== undefined ? Math.round((afterKg - beforeKg) * 10) / 10 : null;

  const viewed = (photo: { id: string; uri: string; date: string }): ViewedPhoto => ({
    id: photo.id,
    uri: photo.uri,
    caption: formatDateKey(photo.date),
    sub: weightOn.has(photo.date) ? formatWeight(weightOn.get(photo.date)!) : null,
  });
  const gapText =
    before && after
      ? deltaKg !== null
        ? L().poids.photos.gapKg(`${deltaKg > 0 ? '+' : deltaKg < 0 ? '−' : '±'}${formatKg(Math.abs(deltaKg))}`, gapDays)
        : L().poids.photos.gap(gapDays)
      : null;

  function toggle(id: string): void {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current.slice(-1), id],
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: L().poids.photos.title }} />
      <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
        {before && after ? (
          <View style={[styles.compare, { backgroundColor: theme.colors.surfaceRaised }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={L().poids.viewer.openCompare}
              style={styles.compareRow}
              onPress={() => setViewer({ photos: [viewed(before), viewed(after)], footer: gapText })}
            >
              {[before, after].map((photo) => (
                <View key={photo.id} style={styles.compareSide}>
                  <Image
                    source={{ uri: photo.uri }}
                    style={[styles.compareImage, { borderRadius: theme.rounded.md }]}
                    resizeMode="cover"
                  />
                  <Text style={[styles.caption, { color: theme.colors.inkPrimary }]}>{formatDateKey(photo.date)}</Text>
                  {weightOn.has(photo.date) ? (
                    <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                      {formatWeight(weightOn.get(photo.date)!)}
                    </Text>
                  ) : null}
                </View>
              ))}
            </Pressable>
            <Text style={[styles.delta, { color: theme.colors.inkPrimary }]}>{gapText}</Text>
            <Text style={[styles.meta, styles.centered, { color: theme.colors.inkSecondary }]}>
              {L().poids.viewer.tapHint}
            </Text>
          </View>
        ) : (
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
            {newestFirst.length === 0 ? L().poids.photos.none : L().poids.photos.hint}
          </Text>
        )}

        {days.length > 0 ? (
          <>
            <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().poids.photos.byDay}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folders}>
              {days.map((day) => {
                const isOpen = opened?.date === day.date;
                const picked = day.photos.filter((photo) => selected.includes(photo.id)).length;
                return (
                  <Pressable
                    key={day.date}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    accessibilityLabel={`${formatDateKey(day.date)} : ${day.photos.length} photo${day.photos.length > 1 ? 's' : ''}`}
                    onPress={() => setOpenDate(day.date)}
                    style={{ width: FOLDER_WIDTH }}
                  >
                    <View>
                      {day.photos.length > 1 ? (
                        <View
                          style={[
                            styles.stack,
                            { backgroundColor: theme.colors.surfaceOverlay, borderRadius: theme.rounded.md },
                          ]}
                        />
                      ) : null}
                      <Image
                        source={{ uri: day.photos[0]!.uri }}
                        style={[
                          styles.cover,
                          {
                            borderRadius: theme.rounded.md,
                            borderColor: isOpen ? theme.colors.accent : 'transparent',
                          },
                        ]}
                      />
                      {day.photos.length > 1 ? (
                        <View style={[styles.badge, { backgroundColor: theme.colors.scrim }]}>
                          <Text style={styles.badgeText}>{day.photos.length}</Text>
                        </View>
                      ) : null}
                      {picked > 0 ? (
                        <View style={[styles.picked, { backgroundColor: theme.colors.accent }]}>
                          <Text style={[styles.badgeText, { color: theme.colors.accentForeground }]}>✓</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.caption, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                      {formatDateKey(day.date)}
                    </Text>
                    {weightOn.has(day.date) ? (
                      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
                        {formatWeight(weightOn.get(day.date)!)}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {opened ? (
          <View style={[styles.day, { backgroundColor: theme.colors.surfaceRaised }]}>
            <Text style={[styles.dayTitle, { color: theme.colors.inkPrimary }]}>
              {formatDateKey(opened.date)} · {opened.photos.length} photo{opened.photos.length > 1 ? 's' : ''}
              {weightOn.has(opened.date) ? ` · ${formatWeight(weightOn.get(opened.date)!)}` : ''}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folders}>
              {opened.photos.map((photo, index) => {
                const isSelected = selected.includes(photo.id);
                return (
                  <Pressable
                    key={photo.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={L().poids.photos.photoLabel(index + 1, formatDateKey(photo.date), isSelected)}
                    onPress={() => toggle(photo.id)}
                    onLongPress={() => setViewer({ photos: [viewed(photo)], footer: null })}
                  >
                    <Image
                      source={{ uri: photo.uri }}
                      style={[
                        styles.large,
                        {
                          width: large,
                          height: large * 1.33,
                          borderRadius: theme.rounded.md,
                          borderColor: isSelected ? theme.colors.accent : 'transparent',
                        },
                      ]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={L().poids.viewer.open}
                      hitSlop={8}
                      onPress={() => setViewer({ photos: [viewed(photo)], footer: null })}
                      style={[styles.expand, { backgroundColor: theme.colors.scrim }]}
                    >
                      <Icon name="expand" size={18} color="#FFFFFF" />
                    </Pressable>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
      <PhotoViewer photos={viewer?.photos ?? []} footer={viewer?.footer} onClose={() => setViewer(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  hint: { fontSize: 13 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  folders: { gap: GAP, paddingRight: 4 },
  // The edge of a second photo behind the cover: a folder holds several.
  stack: { position: 'absolute', top: -4, left: 6, right: -4, height: FOLDER_WIDTH * 1.33 },
  cover: { width: FOLDER_WIDTH, height: FOLDER_WIDTH * 1.33, borderWidth: 3 },
  badge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  picked: {
    position: 'absolute',
    left: 8,
    top: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  day: { borderRadius: 16, padding: 12, gap: 10 },
  dayTitle: { fontSize: 14, fontWeight: '700' },
  large: { borderWidth: 3 },
  meta: { fontSize: 11, marginTop: 2 },
  compare: { borderRadius: 16, padding: 12, gap: 8 },
  compareRow: { flexDirection: 'row', gap: 8 },
  compareSide: { flex: 1, alignItems: 'center' },
  compareImage: { width: '100%', aspectRatio: 0.75 },
  caption: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  delta: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  centered: { textAlign: 'center' },
  expand: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
