import { useEffect, useRef, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { DigestArticle } from '@nexus/types';
import { READING_FONT, RichLine } from '../src/components/digest/RichLine';
import { useDigestActions, useDigests } from '../src/hooks/useDigest';
import { readingMinutes, readingOrder, TOPIC_EMOJI, topicOf } from '../src/lib/digest';
import { sourceOf } from '../src/lib/digest-parser';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Mel, 2026-11-12 — « si on clique sur le titre, l'article s'ouvre, que ce
// soit écrit en sautant des lignes entre chaque paragraphe, que ce soit
// aéré, qu'un humain ait envie de le lire »: the article in the app, each
// part of the e-mail under its heading, a paragraph per line with room
// between them, « Pour toi » set apart, the words to keep, the sources, and
// the next article (« on garde l'ordre du mail ») without going back.

// Lines as paragraphs; consecutive "• " lines as one list.
function Prose({ lines, size = 18 }: { lines: string[]; size?: number }) {
  const theme = useTheme();
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const text = { fontFamily: READING_FONT, fontSize: size, lineHeight: Math.round(size * 1.7), color: theme.colors.inkPrimary };
  const flush = () => {
    if (list.length === 0) return;
    const items = list;
    blocks.push(
      <View key={`list-${blocks.length}`} style={styles.list}>
        {items.map((item, index) => (
          <View key={index} style={styles.item}>
            <Text style={[text, styles.bullet, { color: theme.colors.accentText }]}>•</Text>
            <RichLine text={item} style={[text, styles.itemText]} />
          </View>
        ))}
      </View>,
    );
    list = [];
  };
  for (const line of lines) {
    if (line.startsWith('• ')) {
      list.push(line.slice(2));
    } else {
      flush();
      blocks.push(<RichLine key={`p-${blocks.length}`} text={line} style={text} />);
    }
  }
  flush();
  return <View style={styles.prose}>{blocks}</View>;
}

function Heading({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: theme.colors.accentText }]}>
      {children.toUpperCase()}
    </Text>
  );
}

// A digest read before the 12th's layout: its summary in paragraphs,
// « Concrètement : » set apart.
function LegacySummary({ article }: { article: DigestArticle }) {
  const theme = useTheme();
  const t = L().accueil.digest;
  const text = article.summary ?? '';
  const at = text.indexOf(t.soWhat);
  const body = (at >= 0 ? text.slice(0, at) : text).split(/\n{2,}/).map((line) => line.trim()).filter(Boolean);
  const after = at >= 0 ? text.slice(at + t.soWhat.length).trim() : null;
  return (
    <>
      {body.length > 0 ? <Prose lines={body} /> : null}
      {after ? (
        <View style={[styles.forYou, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Heading>{t.soWhat.replace(/\s*:$/, '')}</Heading>
          <Prose lines={[after]} size={17} />
        </View>
      ) : null}
    </>
  );
}

export default function DigestArticleScreen() {
  const theme = useTheme();
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const params = useLocalSearchParams<{ id?: string; index?: string }>();
  const { data: state } = useDigests();
  const actions = useDigestActions();
  const t = L().accueil.digest;

  const digest = state?.digests.find((one) => one.id === params.id) ?? null;
  const index = Number(params.index);
  const article = digest?.articles[index] ?? null;
  const unread = !!article && !article.readAt;

  // Opened is read: the list shows it so (nothing counts what is left).
  useEffect(() => {
    if (digest && unread) actions.markRead(digest.id, index);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [digest?.id, index, unread]);

  if (!digest || !article) {
    return (
      <View style={[styles.missing, { backgroundColor: theme.colors.surfaceBase }]}>
        <Stack.Screen options={{ title: t.title }} />
        <Text style={[styles.missingText, { color: theme.colors.inkSecondary }]}>{state ? t.missing : ''}</Text>
      </View>
    );
  }

  const order = readingOrder(digest);
  const nextIndex = order[order.indexOf(index) + 1];
  const next = nextIndex !== undefined ? digest.articles[nextIndex] : undefined;
  const kept = !!article.keptCardId;
  const topic = topicOf(article);
  const sources = article.sources?.length ? article.sources : [{ label: article.source, url: article.url }];
  const structured = !!article.sections?.length;

  return (
    <ScrollView
      ref={scroll}
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
    >
      <Stack.Screen
        options={{
          title: t.title,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={kept ? t.keptLabel(article.title) : t.keepLabel(article.title)}
              accessibilityState={{ disabled: kept }}
              disabled={kept}
              onPress={() => actions.keep(digest.id, index)}
              hitSlop={8}
              style={[styles.keep, { borderColor: theme.colors.borderHairline }]}
            >
              <Text style={[styles.keepText, { color: kept ? theme.colors.inkSecondary : theme.colors.accentText }]}>
                {kept ? `★ ${t.kept}` : `☆ ${t.keep}`}
              </Text>
            </Pressable>
          ),
        }}
      />

      <View style={styles.meta}>
        <Text style={[styles.topic, { backgroundColor: theme.colors.surfaceOverlay, color: theme.colors.inkPrimary }]}>
          {TOPIC_EMOJI[topic]} {t.topics[topic]}
        </Text>
        {article.meta ? (
          <Text style={[styles.metaText, { color: theme.colors.inkSecondary }]}>▲ {article.meta}</Text>
        ) : null}
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
        {article.title}
      </Text>
      <Text style={[styles.readtime, { color: theme.colors.inkSecondary }]}>{t.minutes(readingMinutes(article))}</Text>

      {structured
        ? article.sections!.map((section, i) => (
            <View key={i} style={styles.section}>
              {section.heading ? <Heading>{section.heading}</Heading> : null}
              <Prose lines={section.lines} />
            </View>
          ))
        : <LegacySummary article={article} />}

      {article.forYou?.length ? (
        <View style={[styles.section, styles.forYou, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Heading>{t.forYou}</Heading>
          <Prose lines={article.forYou} size={17} />
        </View>
      ) : null}

      {article.words?.length ? (
        <View style={styles.section}>
          <Heading>{t.words}</Heading>
          <View style={styles.words}>
            {article.words.map((word) => (
              <View key={word.term} style={[styles.word, { borderLeftColor: theme.colors.borderHairline }]}>
                <Text style={[styles.term, { color: theme.colors.inkPrimary }]}>{word.term}</Text>
                <Text style={[styles.definition, { color: theme.colors.inkSecondary }]}>{word.definition}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {sources.some((source) => source.url) ? (
        <View style={styles.section}>
          <Heading>{sources.length > 1 ? t.sources : t.source}</Heading>
          <View style={styles.sources}>
            {sources
              .filter((source) => source.url)
              .map((source) => (
                <Pressable
                  key={source.url}
                  accessibilityRole="link"
                  accessibilityLabel={t.sourceLabel(source.label, sourceOf(source.url))}
                  onPress={() => void Linking.openURL(source.url).catch(() => undefined)}
                  style={[styles.source, { borderColor: theme.colors.borderHairline }]}
                >
                  <Text style={[styles.sourceLabel, { color: theme.colors.inkPrimary }]} numberOfLines={1}>
                    {source.label} ↗
                  </Text>
                  <Text style={[styles.sourceHost, { color: theme.colors.inkSecondary }]} numberOfLines={1}>
                    {sourceOf(source.url)}
                  </Text>
                </Pressable>
              ))}
          </View>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() =>
          nextIndex !== undefined
            ? router.replace({ pathname: '/digest-article', params: { id: digest.id, index: String(nextIndex) } })
            : router.back()
        }
        style={[styles.next, { borderTopColor: theme.colors.borderHairline }]}
      >
        <Text style={[styles.nextKicker, { color: theme.colors.accentText }]}>
          {(next
            ? next.kind === 'brief' && article.kind !== 'brief'
              ? t.nowBriefs
              : t.nextArticle
            : t.allDone
          ).toUpperCase()}
        </Text>
        <Text style={[styles.nextTitle, { color: theme.colors.inkPrimary }]}>
          {next ? `${TOPIC_EMOJI[topicOf(next)]} ${next.title}` : t.backToTitles}
        </Text>
        {next ? (
          <Text style={[styles.nextMeta, { color: theme.colors.inkSecondary }]}>
            {t.shortMinutes(readingMinutes(next))}
          </Text>
        ) : null}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 56, maxWidth: 680, width: '100%', alignSelf: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  topic: { fontSize: 12, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  metaText: { fontSize: 13 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.4, marginTop: 14 },
  readtime: { fontSize: 13, marginTop: 8, marginBottom: 30 },
  section: { marginBottom: 34 },
  heading: { fontSize: 13, fontWeight: '700', letterSpacing: 1.1, marginBottom: 12 },
  prose: { gap: 18 },
  list: { gap: 10 },
  item: { flexDirection: 'row', gap: 10 },
  bullet: { width: 12 },
  itemText: { flex: 1 },
  forYou: { borderRadius: 18, padding: 20 },
  words: { gap: 14 },
  word: { borderLeftWidth: 2, paddingLeft: 14, gap: 2 },
  term: { fontSize: 16, fontWeight: '700' },
  definition: { fontFamily: READING_FONT, fontSize: 16, lineHeight: 25 },
  sources: { gap: 8 },
  source: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sourceLabel: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  sourceHost: { flexShrink: 1, fontSize: 13 },
  next: { borderTopWidth: 1, paddingTop: 20, marginTop: 4, gap: 6, minHeight: 44 },
  nextKicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  nextTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  nextMeta: { fontSize: 13 },
  keep: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepText: { fontSize: 14, fontWeight: '600' },
  missing: { flex: 1, padding: 24, justifyContent: 'center' },
  missingText: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
