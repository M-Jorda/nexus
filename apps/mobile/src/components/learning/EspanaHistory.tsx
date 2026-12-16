import { useEffect, useState } from 'react';
import { LayoutAnimation, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ESPANA_CHAPTERS, ESPANA_ERAS, type EspanaChapter } from '../../data/espana-history';
import { database } from '../../offline/database';
import { Icon } from '../ui/Icon';
import { useTheme } from '../../theme/useTheme';
import { L, locale } from '../../i18n';

const SEEN_KEY = 'savoir.espana.seen';

// Mel, 2026-10-11 — Savoir › Histoire d'Espagne: what happened long ago,
// then what shaped today's Spain; each chapter a short text and a video in
// Spanish (src/data/espana-history.ts). A ✓ once its video was opened —
// kept on this phone only. Its own segment of Savoir since 2026-10-12, and
// the screen app/learning/espana.tsx.
export function EspanaHistory() {
  const theme = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState<string[]>([]);

  useEffect(() => {
    void database.localStorage
      .get<string>(SEEN_KEY)
      .then((raw) => {
        const value: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(value)) setSeen(value.filter((id): id is string => typeof id === 'string'));
      })
      .catch(() => undefined);
  }, []);

  function toggle(id: string): void {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(open === id ? null : id);
  }

  function watch(chapter: EspanaChapter): void {
    void Linking.openURL(`https://www.youtube.com/watch?v=${chapter.video.id}`);
    if (seen.includes(chapter.id)) return;
    const next = [...seen, chapter.id];
    setSeen(next);
    void database.localStorage.set(SEEN_KEY, JSON.stringify(next)).catch(() => undefined);
  }

  return (
    <ScrollView style={{ backgroundColor: theme.colors.surfaceBase }} contentContainerStyle={styles.content}>
      <Text style={[styles.intro, { color: theme.colors.inkSecondary }]}>
        {L().savoir.more.spainIntro}{' '}
        {seen.length > 0 ? L().savoir.more.videosSeen(seen.length, ESPANA_CHAPTERS.length) : ''}
      </Text>
      {ESPANA_ERAS.map(({ era, title }) => (
        <View key={era} style={styles.era}>
          <Text accessibilityRole="header" style={[styles.eraTitle, { color: theme.colors.inkSecondary }]}>
            {title[locale()].toUpperCase()}
          </Text>
          {ESPANA_CHAPTERS.filter((chapter) => chapter.era === era).map((chapter) => {
            const shown = chapter[locale()];
            const expanded = open === chapter.id;
            const watched = seen.includes(chapter.id);
            return (
              <View
                key={chapter.id}
                style={[
                  styles.card,
                  { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${shown.title}, ${shown.years}${watched ? L().savoir.more.videoSeen : ''}`}
                  style={styles.head}
                  onPress={() => toggle(chapter.id)}
                >
                  <View style={styles.headText}>
                    <Text style={[styles.years, { color: theme.colors.accentText }]}>{shown.years}</Text>
                    <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>{shown.title}</Text>
                  </View>
                  {watched ? <Icon name="check" size={18} color={theme.colors.successText} /> : null}
                  <Text style={[styles.chevron, { color: theme.colors.accentText }]}>{expanded ? '▾' : '▸'}</Text>
                </Pressable>
                {expanded ? (
                  <View style={styles.body}>
                    <Text style={[styles.text, { color: theme.colors.inkPrimary }]}>{shown.text}</Text>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={L().savoir.more.watchVideo(chapter.video.minutes, chapter.video.channel)}
                      style={[styles.video, { backgroundColor: theme.colors.accent }]}
                      onPress={() => watch(chapter)}
                    >
                      <Icon name="play" size={18} color={theme.colors.accentForeground} />
                      <Text style={[styles.videoText, { color: theme.colors.accentForeground }]}>
                        {L().savoir.spain.watch(chapter.video.minutes)}
                      </Text>
                    </Pressable>
                    <Text style={[styles.source, { color: theme.colors.inkSecondary }]}>
                      {L().savoir.spain.source(chapter.video.channel)}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 18, paddingBottom: 32 },
  intro: { fontSize: 14, lineHeight: 20 },
  era: { gap: 8 },
  eraTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4 },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  headText: { flex: 1, gap: 2 },
  years: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '700', fontFamily: 'serif' },
  chevron: { fontSize: 16, fontWeight: '700' },
  body: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  text: { fontSize: 15, lineHeight: 23 },
  video: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
  },
  videoText: { fontSize: 15, fontWeight: '700' },
  source: { fontSize: 12, textAlign: 'center' },
});
