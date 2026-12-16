import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDigests } from '../../hooks/useDigest';
import { readingOrder, TOPIC_EMOJI, topicOf } from '../../lib/digest';
import { dayKeyDate, formatDate } from '../../i18n/format';
import { localDayKey } from '../../lib/format';
import { useTheme } from '../../theme/useTheme';
import { Tile } from './Tile';
import { L } from '../../i18n';

// Story 19.2 (FR-43): the morning dev digest. Mel, 2026-11-11 — « qui
// donne envie d'y aller », but « pas de points indiquant qu'il en reste à
// lire, juste l'onglet visible »: a teaser — the day's sections, one title
// and its summary — and a tap opens the reading page. Nothing counted.
// Mel, 2026-11-12 — « toujours visible »: the last digest whatever its day
// (« ta dernière veille · mardi 10 »), hidden only before the first one.
export function DigestTile() {
  const theme = useTheme();
  const router = useRouter();
  const { data: state } = useDigests();
  const t = L().accueil.digest;

  const digest = state?.digests[0];
  if (!digest || digest.articles.length === 0) {
    return null;
  }
  const isToday = digest.day === localDayKey();
  const isYesterday = digest.day === localDayKey(new Date(Date.now() - 86_400_000));
  const kicker = isToday
    ? t.kicker
    : isYesterday
      ? t.yesterdayKicker
      : t.lastKicker(formatDate(dayKeyDate(digest.day), { weekday: 'long', day: 'numeric' }));
  // A title not opened yet if there is one, in the reading order: the teaser stays fresh.
  const order = readingOrder(digest).map((index) => digest.articles[index]!);
  const shown = order.find((article) => !article.readAt) ?? order[0]!;
  const teaser = (shown.sections?.[0]?.lines[0] ?? shown.summary ?? '').replace(/\*\*|`/g, '');
  const emojis = [...new Set(digest.articles.map((article) => TOPIC_EMOJI[topicOf(article)]))].join(' ');

  return (
    <Tile
      label={`${kicker} · ${t.articles(digest.articles.length)}`}
      accessibilityLabel={t.tileSpoken(digest.articles.length, shown.title)}
      onPress={() => router.push('/digest')}
    >
      <View style={styles.body}>
        <Text style={styles.emojis}>{emojis}</Text>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} numberOfLines={3}>
          {shown.title}
        </Text>
        {teaser ? (
          <Text style={[styles.summary, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
            {teaser}
          </Text>
        ) : null}
        <Text style={[styles.more, { color: theme.colors.accentText }]}>{t.openAll} →</Text>
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  body: { gap: 6, marginTop: 4 },
  emojis: { fontSize: 16, letterSpacing: 2 },
  title: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  summary: { fontSize: 14, lineHeight: 20 },
  more: { fontSize: 14, fontWeight: '600', marginTop: 2 },
});
