import { useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import type { ConceptStage, LearningLibraryConcept, LearningLibraryTopic } from '@nexus/types';
import { SpaceHeader } from '../../src/components/ui/SpaceHeader';
import { Icon, type IconName } from '../../src/components/ui/Icon';
import {
  useCreateTopic,
  useLearningToday,
  useLibrary,
  useOfflineLessons,
  useTopics,
} from '../../src/hooks/useLearning';
import { learningApi } from '../../src/api/learning.api';
import { ArrangeableStack } from '../../src/components/ui/ArrangeableStack';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { EspanaHistory } from '../../src/components/learning/EspanaHistory';
import { AudioLibrary } from '../../src/components/learning/AudioLibrary';
import { useSubTab } from '../../src/hooks/useSubTab';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { dayKeyDate, formatDate } from '../../src/i18n/format';

// A lesson takes the PC a minute or two to write.
const WRITE_RECHECKS_MS = [45_000, 90_000, 150_000];

// Mel, 2026-10-12 — « que les parties Histoire d'Espagne et les infos de
// l'app soient séparées »: NEXUS (its lessons, tools, library) and Spain.
// Mel, 2026-11-06 — « un onglet audio »: the PC's audios (NEXUS only: the
// Alpha has no Savoir).
const TABS = ['nexus', 'espana', 'audio'] as const;
// Read when shown, in the language in use.
const options = () =>
  [
    { value: 'nexus', label: 'NEXUS' },
    { value: 'espana', label: L().savoir.tab.spain },
    { value: 'audio', label: L().savoir.audio.tab },
  ] as const;

const stageLabel = (stage: ConceptStage | 'new'): string => L().savoir.tab.stages[stage];

// Mel, 2026-09-28 — Savoir: tonight's lesson, the topic of the month, every
// topic's concepts by difficulty (their lessons readable offline), the
// glossary, asking NEXUS and the mock interview.
export default function SavoirScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: today } = useLearningToday();
  const { data: library, refetch, isRefetching } = useLibrary();
  const { data: topics } = useTopics();
  const offline = useOfflineLessons(library);
  const [open, setOpen] = useState<string | null>('nexus');
  const [tab, setTab] = useSubTab(TABS, 'nexus');
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const lessonCount = (library?.topics ?? []).reduce(
    (sum, topic) => sum + topic.concepts.reduce((s, concept) => s + concept.lessons.length, 0),
    0,
  );

  const shortcut = (label: string, icon: IconName, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      style={[
        styles.shortcut,
        { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
      ]}
      onPress={onPress}
    >
      <Icon name={icon} size={20} color={theme.colors.accentText} />
      <Text style={[styles.shortcutText, ink]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.surfaceBase }]}>
      <SpaceHeader title={L().socle.tabs.savoir} />
      <SegmentedControl options={options()} value={tab} onChange={setTab} />
      {tab === 'espana' ? (
        <EspanaHistory />
      ) : tab === 'audio' ? (
        <AudioLibrary />
      ) : (
        <KeyboardAwareScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                void queryClient.invalidateQueries({ queryKey: ['learning'] });
                void refetch();
              }}
            />
          }
        >
          {/* Mel, 2026-10-10: no evening lesson nor quiz any more — a lesson
            begun and not finished, to pick up. */}
          <ArrangeableStack
            storageKey="savoir"
            gap={12}
            cards={[
              {
                id: 'continue',
                name: L().savoir.tab.continue,
                node:
                  today?.lesson && today.lesson.familiarity === null ? (
                    <Pressable
                      accessibilityRole="button"
                      style={[
                        styles.card,
                        { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
                      ]}
                      onPress={() => router.push({ pathname: '/learning/[id]', params: { id: today.lesson!.id } })}
                    >
                      <Text style={[styles.cardLabel, soft]}>{L().savoir.tab.continueTitle}</Text>
                      <Text style={[styles.cardTitle, ink]} numberOfLines={2}>
                        {today.lesson.en.title}
                      </Text>
                      <Text style={[styles.meta, soft]}>
                        {today.lesson.topicTitle} · {today.lesson.readingMinutes} min
                      </Text>
                    </Pressable>
                  ) : null,
              },
              {
                id: 'shortcuts',
                name: L().savoir.tab.shortcuts,
                node: (
                  <View style={styles.shortcuts}>
                    {shortcut(L().savoir.tab.ask, 'chat', () => router.push('/learning/ask'))}
                    {shortcut(L().savoir.tab.glossary, 'memory', () => router.push('/learning/glossary'))}
                    {shortcut(L().savoir.tab.mastery, 'star', () => router.push('/learning/mastery'))}
                    {/* Mel, 2026-11-11 — the dev digest, one tap away. */}
                    {shortcut(L().savoir.tab.digest, 'newspaper', () => router.push('/digest'))}
                  </View>
                ),
              },
              { id: 'month', name: L().savoir.tab.month, node: <TopicOfTheMonth topics={topics} /> },
              {
                id: 'library',
                name: L().savoir.tab.library,
                node: (
                  <>
                    {(library?.topics ?? []).map((topic) => (
                      <TopicSection
                        key={topic.id}
                        topic={topic}
                        open={open === topic.id}
                        onToggle={() => setOpen(open === topic.id ? null : topic.id)}
                      />
                    ))}
                  </>
                ),
              },
              {
                id: 'collection',
                name: L().savoir.tab.collection,
                node: (
                  <>
                    {/* Mel, 2026-10-10 — « les notions acquises n'apparaissent plus en haut
                      de page »: the collection at the bottom. */}
                    <Collection topics={library?.topics ?? []} />
                  </>
                ),
              },
            ]}
          />

          {library ? (
            <Text style={[styles.meta, soft, styles.center]}>{L().savoir.tab.offline(offline, lessonCount)}</Text>
          ) : (
            <Text style={[styles.meta, soft, styles.center]}>{L().savoir.tab.loading}</Text>
          )}
        </KeyboardAwareScrollView>
      )}
    </View>
  );
}

function TopicOfTheMonth({ topics }: { topics: ReturnType<typeof useTopics>['data'] }) {
  const theme = useTheme();
  const create = useCreateTopic();
  const [title, setTitle] = useState('');
  if (!topics) return null;
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };
  const box = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  if (!topics.unlocked) {
    const percent = Math.round(topics.mastery * 100);
    return (
      <View style={box}>
        <Text style={[styles.cardLabel, soft]}>{L().savoir.tab.monthTitle}</Text>
        <Text style={[styles.text, ink]}>{L().savoir.tab.unlock(percent)}</Text>
        <View style={[styles.bar, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <View
            style={[
              styles.barFill,
              { width: `${Math.min(100, (percent / 75) * 100)}%`, backgroundColor: theme.colors.accent },
            ]}
          />
        </View>
      </View>
    );
  }
  if (topics.current) {
    return (
      <View style={box}>
        <Text style={[styles.cardLabel, soft]}>{L().savoir.tab.monthTitle}</Text>
        <Text style={[styles.cardTitle, ink]}>{topics.current.title}</Text>
      </View>
    );
  }

  function choose(value: string): void {
    const chosen = value.trim();
    if (chosen.length < 3) return;
    Alert.alert(L().savoir.tab.month, L().savoir.tab.oneTopic(chosen), [
      { text: L().common.cancel, style: 'cancel' },
      {
        text: L().savoir.tab.choose,
        onPress: () =>
          create.mutate(chosen, {
            onError: () => Alert.alert(L().common.error, L().savoir.tab.topicFailed),
          }),
      },
    ]);
  }

  return (
    <View style={box}>
      <Text style={[styles.cardLabel, soft]}>{L().savoir.tab.yourChoice}</Text>
      {create.isPending ? <Text style={[styles.text, soft]}>{L().savoir.tab.writing}</Text> : null}
      <View style={styles.chips}>
        {topics.suggestions.map((suggestion) => (
          <Pressable
            key={suggestion}
            accessibilityRole="button"
            disabled={create.isPending}
            style={[styles.chip, { borderColor: theme.colors.borderHairline }]}
            onPress={() => choose(suggestion)}
          >
            <Text style={[styles.chipText, ink]}>{suggestion}</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        value={title}
        onChangeText={setTitle}
        placeholder={L().savoir.tab.ownTopic}
        placeholderTextColor={theme.colors.inkDisabled}
        returnKeyType="done"
        onSubmitEditing={() => choose(title)}
        style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
      />
    </View>
  );
}

// Mel, 2026-10-05 — the concepts acquired, from every topic: what the
// evenings have built, each one opening its latest lesson.
function Collection({ topics }: { topics: LearningLibraryTopic[] }) {
  const theme = useTheme();
  const router = useRouter();
  const acquired = topics.flatMap((topic) => topic.concepts.filter((concept) => concept.stage === 'acquired'));
  if (topics.length === 0) return null;
  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Text style={[styles.cardLabel, { color: theme.colors.inkSecondary }]}>
        {L().savoir.tab.collectionTitle(acquired.length)}
      </Text>
      {acquired.length === 0 ? (
        <Text style={[styles.text, { color: theme.colors.inkSecondary }]}>{L().savoir.tab.collectionEmpty}</Text>
      ) : (
        <View style={styles.chips}>
          {acquired.map((concept) => (
            <Pressable
              key={concept.id}
              accessibilityRole="button"
              disabled={concept.lessons.length === 0}
              onPress={() => {
                const latest = concept.lessons[0];
                if (latest) router.push({ pathname: '/learning/[id]', params: { id: latest.id } });
              }}
              style={[styles.chip, { borderColor: theme.colors.accent }]}
            >
              <Text style={[styles.meta, { color: theme.colors.inkPrimary, fontWeight: '600' }]}>
                ★ {concept.title}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function TopicSection({ topic, open, onToggle }: { topic: LearningLibraryTopic; open: boolean; onToggle: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const done = topic.concepts.filter((concept) => concept.stage === 'validated' || concept.stage === 'acquired').length;
  const levels = [...new Set(topic.concepts.map((concept) => concept.level))].sort((a, b) => a - b);

  const queryClient = useQueryClient();
  const [writing, setWriting] = useState<Set<string>>(new Set());

  // Mel, 2026-10-10 — « toutes les leçons sont désormais disponibles »: a
  // concept without a lesson has it written on the PC (a minute or two);
  // the library reloads as it comes.
  function openConcept(concept: LearningLibraryConcept): void {
    const latest = concept.lessons[0];
    if (latest) {
      router.push({ pathname: '/learning/[id]', params: { id: latest.id } });
      return;
    }
    if (writing.has(concept.id)) return;
    learningApi
      .conceptLesson(concept.id)
      .then(() => {
        setWriting((current) => new Set(current).add(concept.id));
        for (const delay of WRITE_RECHECKS_MS) {
          setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['learning'] }), delay);
        }
      })
      .catch(() => Alert.alert(L().savoir.tab.lesson, L().savoir.tab.pcAway));
  }

  return (
    <View
      style={[styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.topicHead}
        onPress={onToggle}
      >
        <View style={styles.flex}>
          <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>{topic.title}</Text>
          <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
            {L().savoir.tab.validated(done, topic.concepts.length)}
            {topic.month ? ` · ${topic.month}` : ''}
          </Text>
          {/* Mel, 2026-10-05 — the topic's gauge. */}
          <View style={[styles.bar, { backgroundColor: theme.colors.surfaceOverlay }]}>
            <View
              style={[
                styles.barFill,
                {
                  width: `${topic.concepts.length ? Math.round((done / topic.concepts.length) * 100) : 0}%`,
                  backgroundColor: theme.colors.accent,
                },
              ]}
            />
          </View>
        </View>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={20} color={theme.colors.inkSecondary} />
      </Pressable>
      {open
        ? levels.map((level) => (
            <View key={level} style={styles.level}>
              <Text style={[styles.levelTitle, { color: theme.colors.inkSecondary }]}>
                {L().savoir.tab.level(level)}
              </Text>
              {topic.concepts
                .filter((concept) => concept.level === level)
                .map((concept) => {
                  const stage = concept.stage ?? 'new';
                  // Mel, 2026-10-02 — its latest lesson finished, a concept
                  // still "learning" waits for its review, not for Mel.
                  const finished = stage === 'learning' && concept.lessons[0]?.familiarity != null;
                  const label = finished
                    ? L().savoir.tab.finished(
                        concept.nextReviewAt
                          ? formatDate(dayKeyDate(concept.nextReviewAt.slice(0, 10)), {
                              day: 'numeric',
                              month: 'numeric',
                            })
                          : null,
                      )
                    : stageLabel(stage);
                  return (
                    <Pressable
                      key={concept.id}
                      accessibilityRole="button"
                      accessibilityHint={concept.lessons.length ? undefined : L().savoir.tab.writeHint}
                      style={[styles.concept, { borderBottomColor: theme.colors.borderHairline }]}
                      onPress={() => openConcept(concept)}
                    >
                      <Text style={[styles.conceptTitle, { color: theme.colors.inkPrimary }]} numberOfLines={2}>
                        {concept.title}
                      </Text>
                      <Text
                        style={[
                          styles.stage,
                          { color: stage === 'new' ? theme.colors.inkDisabled : theme.colors.accentText },
                        ]}
                      >
                        {concept.lessons.length === 0
                          ? writing.has(concept.id)
                            ? L().savoir.tab.beingWritten
                            : L().savoir.tab.toWrite
                          : label}
                        {concept.lessons.length > 1 ? L().savoir.tab.lessons(concept.lessons.length) : ''}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  cardLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  cardTitle: { fontSize: 17, fontWeight: '700', lineHeight: 22 },
  meta: { fontSize: 12 },
  text: { fontSize: 14, lineHeight: 20 },
  center: { textAlign: 'center', marginTop: 4 },
  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcut: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center', gap: 6 },
  shortcutText: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 6 },
  barFill: { height: 8, borderRadius: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 13 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginTop: 6 },
  topicHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  level: { marginTop: 8 },
  levelTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 2 },
  concept: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  conceptTitle: { flex: 1, fontSize: 14 },
  stage: { fontSize: 12, fontWeight: '600' },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
