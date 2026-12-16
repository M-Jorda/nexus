import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import type { Digest, DigestTopic } from '@nexus/types';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { RelayLink } from '../src/components/digest/RelayLink';
import { useDigestActions, useDigests } from '../src/hooks/useDigest';
import { localDayKey } from '../src/lib/format';
import { readingOrder, TOPIC_EMOJI, topicOf } from '../src/lib/digest';
import { dayKeyDate, formatDate } from '../src/i18n/format';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';

// Mel, 2026-11-11 — « une section dev digest accessible rapidement, qui
// donne envie d'y aller, et une lecture agréable ». « Pas de barre de
// progression… pas de points indiquant qu'il en reste à lire »: nothing
// counts what is left; an article opened is only shown read.
// Mel, 2026-11-12 — « pour chaque article on ne voit que le titre, si on
// clique sur le titre, l'article s'ouvre » (app/digest-article.tsx): the day,
// « L'essentiel », the days and sections one tap away, then only titles —
// the detailed subjects, then the brèves, in the e-mail's order.

function dayChip(day: string): string {
  if (day === localDayKey()) return L().accueil.digest.today;
  if (day === localDayKey(new Date(Date.now() - 86_400_000))) return L().accueil.digest.yesterday;
  return formatDate(dayKeyDate(day), { weekday: 'short', day: 'numeric' });
}

// "Sécurité : un mot de passe…" → the rubric in bold.
function BriefLine({ line }: { line: string }) {
  const theme = useTheme();
  const at = line.indexOf(' : ');
  const rubric = at > 0 && at <= 40 ? line.slice(0, at) : null;
  return (
    <Text style={[styles.briefLine, { color: theme.colors.inkPrimary }]}>
      {rubric ? (
        <>
          <Text style={styles.briefRubric}>{rubric} :</Text>
          {line.slice(at + 2)}
        </>
      ) : (
        `• ${line}`
      )}
    </Text>
  );
}

function TitleRows({
  digest,
  indexes,
  small,
  onOpen,
}: {
  digest: Digest;
  indexes: number[];
  small?: boolean;
  onOpen: (index: number) => void;
}) {
  const theme = useTheme();
  const t = L().accueil.digest;
  return (
    <View style={[styles.titles, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}>
      {indexes.map((index, position) => {
        const article = digest.articles[index]!;
        const read = !!article.readAt;
        return (
          <Pressable
            key={`${index}-${article.url}`}
            accessibilityRole="button"
            accessibilityLabel={read ? t.readSpoken(article.title) : t.openLabel(article.title)}
            onPress={() => onOpen(index)}
            style={({ pressed }) => [
              styles.row,
              small && styles.rowSmall,
              position > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.borderHairline },
              pressed && { backgroundColor: theme.colors.surfaceOverlay },
            ]}
          >
            <Text style={styles.rowEmoji}>{TOPIC_EMOJI[topicOf(article)]}</Text>
            <Text
              style={[
                styles.rowTitle,
                small && styles.rowTitleSmall,
                { color: read ? theme.colors.inkSecondary : theme.colors.inkPrimary },
                read && styles.rowTitleRead,
              ]}
            >
              {article.title}
            </Text>
            <Text style={[styles.rowMark, { color: read ? theme.colors.successText : theme.colors.inkSecondary }]}>
              {read ? '✓' : '›'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function DigestScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data: state, isLoading, refetch, isRefetching } = useDigests();
  const actions = useDigestActions();
  const [dayId, setDayId] = useState<string | null>(null);
  const [topic, setTopic] = useState<DigestTopic | 'all'>('all');
  const [changingRelay, setChangingRelay] = useState(false);
  const t = L().accueil.digest;

  const digests = state?.digests ?? [];
  const digest = digests.find((one) => one.id === dayId) ?? digests[0] ?? null;
  const topics = useMemo(() => {
    const counts = new Map<DigestTopic, number>();
    for (const article of digest?.articles ?? []) counts.set(topicOf(article), (counts.get(topicOf(article)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [digest]);

  const screen = (children: ReactNode) => (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <Stack.Screen options={{ title: t.title }} />
      {children}
    </KeyboardAwareScrollView>
  );

  if (isLoading || !state) return screen(null);

  const problem = state.error ? (
    <Text style={[styles.problem, { color: theme.colors.warningText, backgroundColor: theme.colors.warningSurface }]}>
      {t.relayError[state.error]}
    </Text>
  ) : null;

  const relay = (
    <>
      {changingRelay ? <RelayLink onLink={(url) => actions.link(url)} /> : null}
      <Pressable accessibilityRole="button" style={styles.relayToggle} onPress={() => setChangingRelay((on) => !on)}>
        <Text style={[styles.relayToggleText, { color: theme.colors.inkSecondary }]}>{t.changeRelay}</Text>
      </Pressable>
    </>
  );

  if (!state.linked) {
    return screen(<RelayLink onLink={(url) => actions.link(url)} />);
  }
  if (!digest) {
    return screen(
      <>
        {problem}
        <View style={[styles.empty, { borderColor: theme.colors.borderHairline }]}>
          <Text style={styles.emptyEmoji}>☕</Text>
          <Text style={[styles.emptyTitle, { color: theme.colors.inkPrimary }]}>{t.emptyTitle}</Text>
          <Text style={[styles.emptyBody, { color: theme.colors.inkSecondary }]}>{t.emptyBody}</Text>
        </View>
        {relay}
      </>,
    );
  }

  const shown = readingOrder(digest).filter((index) => topic === 'all' || topicOf(digest.articles[index]!) === topic);
  const detailed = shown.filter((index) => digest.articles[index]!.kind !== 'brief');
  const briefs = shown.filter((index) => digest.articles[index]!.kind === 'brief');
  // Two groups only when the day has both (an older digest is one list).
  const grouped = digest.articles.some((article) => article.kind === 'brief');
  const open = (index: number) =>
    router.push({ pathname: '/digest-article', params: { id: digest.id, index: String(index) } });

  const chip = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? theme.colors.accent : theme.colors.borderHairline,
          backgroundColor: selected ? theme.colors.accent : theme.colors.surfaceRaised,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }]}>
        {label}
      </Text>
    </Pressable>
  );

  const group = (label: string) => (
    <Text accessibilityRole="header" style={[styles.group, { color: theme.colors.inkSecondary }]}>
      {label.toUpperCase()}
    </Text>
  );

  return screen(
    <>
      <View style={styles.hero}>
        <Text style={[styles.kicker, { color: theme.colors.accentText }]}>
          {formatDate(dayKeyDate(digest.day), { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}
        </Text>
        <Text accessibilityRole="header" style={[styles.heroTitle, { color: theme.colors.inkPrimary }]}>
          {t.heroTitle}
        </Text>
        <Text style={[styles.heroSub, { color: theme.colors.inkSecondary }]}>{t.articles(digest.articles.length)}</Text>
      </View>

      {digest.brief && digest.brief.length > 0 ? (
        <View style={[styles.brief, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Text style={[styles.briefTitle, { color: theme.colors.accentText }]}>
            {(grouped ? t.essentiel : t.brief).toUpperCase()}
          </Text>
          {digest.brief.map((line) => (
            <BriefLine key={line} line={line} />
          ))}
        </View>
      ) : null}

      {problem}

      {digests.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {digests.map((one) =>
            chip(one.id, dayChip(one.day), one.id === digest.id, () => {
              setDayId(one.id);
              setTopic('all');
            }),
          )}
        </ScrollView>
      ) : null}

      {topics.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chip('all', t.all, topic === 'all', () => setTopic('all'))}
          {topics.map(([key, count]) =>
            chip(key, `${TOPIC_EMOJI[key]} ${t.topics[key]} ${count}`, topic === key, () =>
              setTopic(topic === key ? 'all' : key),
            ),
          )}
        </ScrollView>
      ) : null}

      {detailed.length > 0 ? (
        <>
          {grouped ? group(t.detailedGroup) : null}
          <TitleRows digest={digest} indexes={detailed} onOpen={open} />
        </>
      ) : null}
      {briefs.length > 0 ? (
        <>
          {group(t.briefGroup)}
          <TitleRows digest={digest} indexes={briefs} small onOpen={open} />
        </>
      ) : null}

      {relay}
    </>,
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 14 },
  hero: { gap: 4, paddingTop: 4, paddingBottom: 4 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  heroTitle: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  heroSub: { fontSize: 14 },
  problem: { fontSize: 13, lineHeight: 19, padding: 10, borderRadius: 12, overflow: 'hidden' },
  chips: { gap: 8, paddingRight: 16 },
  chip: { justifyContent: 'center', minHeight: 36, paddingHorizontal: 12, borderWidth: 1, borderRadius: 999 },
  chipText: { fontSize: 13, fontWeight: '600' },
  brief: { borderRadius: 16, padding: 14, gap: 10 },
  briefTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  briefLine: { fontSize: 15, lineHeight: 22 },
  briefRubric: { fontWeight: '700' },
  group: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, marginTop: 8, marginBottom: -4, marginHorizontal: 4 },
  titles: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, minHeight: 56 },
  rowSmall: { paddingVertical: 13 },
  rowEmoji: { fontSize: 18, lineHeight: 24, width: 22, textAlign: 'center' },
  rowTitle: { flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '600' },
  rowTitleSmall: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  rowTitleRead: { fontWeight: '500' },
  rowMark: { fontSize: 16, lineHeight: 23, fontWeight: '700' },
  relayToggle: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  relayToggleText: { fontSize: 13, textDecorationLine: 'underline' },
  empty: { borderWidth: 1, borderRadius: 20, padding: 24, alignItems: 'center', gap: 8, marginTop: 24 },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
