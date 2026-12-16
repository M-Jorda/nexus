import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { LessonLang, TechLesson } from '@nexus/types';
import { useTheme } from '../../theme/useTheme';
import { LessonBody } from './LessonBody';
import { CodeWalkthrough } from './CodeWalkthrough';
import { ExplainCheck } from './ExplainCheck';
import { ListenButton } from './ListenButton';
import { spokenText } from '../../lib/speak';
import { L } from '../../i18n';

const FALLBACK_CHARS = 320;
// A horizontal swipe longer than this turns the card.
const SWIPE_PX = 60;

// Mel, 2026-10-10: no more QCM — the last card, Mel explains it and the AI
// judges (ExplainCheck).
type Step = 'notion' | 'code' | 'explique';
const stepLabel = (step: Step): string => L().savoir.more.steps[step];

// A lesson written before the short definition: its first paragraph, plain.
function summaryOf(text: TechLesson['en']): string {
  if (text.summary) return text.summary;
  const first = text.body.split(/\n\s*\n/).find((part) => part.trim() && !part.trim().startsWith('## ')) ?? '';
  const plain = first
    .replace(/\[\[([^\]|]+)\|[^\]]+\]\]/g, '$1')
    .replace(/`/g, '')
    .trim();
  return plain.length > FALLBACK_CHARS ? `${plain.slice(0, FALLBACK_CHARS).trimEnd()}…` : plain;
}

// Mel, 2026-09-28 — one lesson: English by default, French on demand.
// Mel, 2026-09-30 — first the concept defined like a dictionary entry, the
// evening QCM and the tag; the long explanation behind a link (`full`).
// Mel, 2026-10-05 — as cards, one at a time: the notion, the code explained,
// the questions, the tag. Swipe, the steps or « Suivant » turn them;
// `onStepChange` lets the screen bring the new card's top into view.
export function LessonView({
  lesson,
  full = false,
  onStepChange,
}: {
  lesson: TechLesson;
  full?: boolean;
  onStepChange?: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [lang, setLang] = useState<LessonLang>('en');
  const text = lesson[lang];
  const steps = useMemo<Step[]>(
    () => ['notion', ...(lesson.code ? (['code'] as const) : []), 'explique'],
    [lesson.code],
  );
  const [index, setIndex] = useState(0);
  const step = steps[Math.min(index, steps.length - 1)]!;
  const fade = useRef(new Animated.Value(1)).current;

  const goTo = (next: number) => {
    if (next < 0 || next >= steps.length || next === index) return;
    fade.setValue(0.2);
    setIndex(next);
    onStepChange?.();
  };
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [index, fade]);

  // Read on each gesture: the latest index, not the first render's.
  const turn = useRef(goTo);
  turn.current = goTo;
  const indexRef = useRef(index);
  indexRef.current = index;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderRelease: (_e, g) => {
        if (g.dx <= -SWIPE_PX) turn.current(indexRef.current + 1);
        else if (g.dx >= SWIPE_PX) turn.current(indexRef.current - 1);
      },
    }),
  ).current;

  const listen = (
    <ListenButton
      text={spokenText([text.title, summaryOf(text), text.body])}
      language={lang === 'en' ? 'en-US' : 'fr-FR'}
    />
  );
  const header = (
    <View style={styles.meta}>
      <Text style={[styles.concept, { color: theme.colors.inkSecondary }]} numberOfLines={2}>
        {lesson.conceptTitle} · {L().savoir.more.level(lesson.level, L().savoir.more.levels[lesson.level] ?? '')}
      </Text>
      <View style={[styles.toggle, { borderColor: theme.colors.borderHairline }]} accessibilityRole="radiogroup">
        {(['en', 'fr'] as const).map((code) => {
          const selected = code === lang;
          return (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={code === 'en' ? L().savoir.more.english : L().savoir.more.french}
              onPress={() => setLang(code)}
              style={[styles.toggleOption, selected && { backgroundColor: theme.colors.accent }]}
            >
              <Text
                style={{ color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary, fontWeight: '700' }}
              >
                {code.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  if (full) {
    return (
      <View style={styles.wrap}>
        {header}
        {listen}
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]} accessibilityRole="header">
          {text.title}
        </Text>
        <View style={[styles.definition, { borderLeftColor: theme.colors.accent }]}>
          <Text style={[styles.definitionText, { color: theme.colors.inkPrimary }]}>{summaryOf(text)}</Text>
        </View>
        <LessonBody body={text.body} terms={lesson.terms} lang={lang} />
        {lesson.code ? <CodeWalkthrough code={lesson.code} lang={lang} /> : null}
      </View>
    );
  }

  const done = lesson.familiarity !== null;
  return (
    <View style={styles.wrap}>
      {header}
      {listen}
      <View style={styles.steps} accessibilityRole="tablist">
        {steps.map((name, position) => {
          const selected = position === index;
          return (
            <Pressable
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => goTo(position)}
              style={[
                styles.stepTab,
                { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                selected && { backgroundColor: theme.colors.accent },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.stepText,
                  { color: selected ? theme.colors.accentForeground : theme.colors.inkSecondary },
                ]}
              >
                {name === 'explique' && done ? '✓ ' : ''}
                {stepLabel(name)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Animated.View style={[styles.card, { opacity: fade }]} {...pan.panHandlers}>
        {step === 'notion' ? (
          <View style={styles.wrap}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]} accessibilityRole="header">
              {text.title}
            </Text>
            <View style={[styles.definition, { borderLeftColor: theme.colors.accent }]}>
              <Text style={[styles.definitionText, { color: theme.colors.inkPrimary }]}>{summaryOf(text)}</Text>
            </View>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/learning/[id]', params: { id: lesson.id, full: '1' } })}
            >
              <Text style={[styles.link, { color: theme.colors.accentText }]}>
                {L().savoir.labels.fullExplanation(lesson.readingMinutes)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/learning/ask', params: { about: lesson.conceptTitle } })}
            >
              <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().savoir.more.deepen}</Text>
            </Pressable>
          </View>
        ) : step === 'code' && lesson.code ? (
          <CodeWalkthrough code={lesson.code} lang={lang} />
        ) : (
          <ExplainCheck lesson={lesson} lang={lang} />
        )}
      </Animated.View>

      {index < steps.length - 1 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => goTo(index + 1)}
          style={[styles.next, { borderColor: theme.colors.accent }]}
        >
          <Text style={[styles.nextText, { color: theme.colors.accentText }]}>
            {L().savoir.more.nextStep(stepLabel(steps[index + 1]!))}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  concept: { flex: 1, fontSize: 12 },
  toggle: { flexDirection: 'row', borderWidth: 1, borderRadius: 999, overflow: 'hidden' },
  toggleOption: { paddingHorizontal: 12, paddingVertical: 6 },
  steps: { flexDirection: 'row', gap: 6 },
  stepTab: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  stepText: { fontSize: 12, fontWeight: '700' },
  card: { minHeight: 160 },
  title: { fontSize: 24, fontWeight: '800', lineHeight: 30 },
  definition: { borderLeftWidth: 3, paddingLeft: 12 },
  definitionText: { fontSize: 17, lineHeight: 25 },
  link: { fontSize: 15, fontWeight: '600', paddingVertical: 6 },
  next: { minHeight: 46, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  nextText: { fontSize: 15, fontWeight: '700' },
});
