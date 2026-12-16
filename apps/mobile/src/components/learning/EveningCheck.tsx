import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { effectiveFamiliarity, type Familiarity, type LessonLang, type TechLesson } from '@nexus/types';
import { useLessonStreak, useTagLesson } from '../../hooks/useLearning';
import { canReachPc } from '../../offline/can-reach-pc';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

// Read when shown, in the language in use.
const tags = (): Array<{ value: Familiarity; label: string }> =>
  (['known', 'some', 'new'] as const).map((value) => ({ value, label: L().savoir.check.tags[value] }));

// The new concept is written on the PC in about a minute: read again then.
const NEXT_LESSON_RECHECKS_MS = [60_000, 120_000, 180_000];

export type Picked = Record<string, number>;

// The QCM's score once every question is answered, else null.
export function eveningScore(lesson: TechLesson, picked: Picked): { right: number; total: number } | null {
  const questions = lesson.evening;
  if (questions.length === 0 || questions.some((question) => picked[question.id] === undefined)) return null;
  return {
    right: questions.filter((question) => picked[question.id] === question.answerIndex).length,
    total: questions.length,
  };
}

// Mel, 2026-09-30 — the evening: two or three QCM on the concept, checked at
// once on the phone. Mel, 2026-10-05 — its own card of the lesson.
export function EveningQuestions({
  lesson,
  lang,
  picked,
  onPick,
}: {
  lesson: TechLesson;
  lang: LessonLang;
  picked: Picked;
  onPick: (questionId: string, index: number) => void;
}) {
  const theme = useTheme();
  const ink = { color: theme.colors.inkPrimary };
  const questions = lesson.evening;
  const score = eveningScore(lesson, picked);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().savoir.check.questions}</Text>
      {questions.map((question, number) => {
        const text = question[lang].choices.length === question.en.choices.length ? question[lang] : question.en;
        const choice = picked[question.id];
        return (
          <View key={question.id} style={styles.question}>
            <Text style={[styles.questionText, ink]}>
              {number + 1}. {text.question}
            </Text>
            {text.choices.map((label, index) => {
              const isRight = index === question.answerIndex;
              const revealed = choice !== undefined;
              const colour = !revealed
                ? theme.colors.borderHairline
                : isRight
                  ? theme.colors.success
                  : index === choice
                    ? theme.colors.danger
                    : theme.colors.borderHairline;
              return (
                <Pressable
                  key={`${index}-${label}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: index === choice, disabled: revealed }}
                  disabled={revealed}
                  onPress={() => onPick(question.id, index)}
                  style={[
                    styles.choice,
                    { borderColor: colour, borderWidth: revealed && colour !== theme.colors.borderHairline ? 2 : 1 },
                  ]}
                >
                  <Text style={[styles.choiceText, ink]}>{label}</Text>
                </Pressable>
              );
            })}
            {choice !== undefined ? (
              <Text
                style={[
                  styles.verdict,
                  { color: choice === question.answerIndex ? theme.colors.successText : theme.colors.danger },
                ]}
              >
                {choice === question.answerIndex ? L().savoir.check.exact : L().savoir.check.notQuite}
              </Text>
            ) : null}
          </View>
        );
      })}
      {score ? (
        <Text style={[styles.score, ink]}>
          {score.right}/{score.total} bonne{score.right > 1 ? 's' : ''} réponse{score.right > 1 ? 's' : ''}
        </Text>
      ) : null}
    </View>
  );
}

// Mel, 2026-09-30 — the tag (known / a little / not at all) that says when
// the concept comes back; known brings a new concept. Mel, 2026-10-02 — the
// tag is only chosen here; « Terminer la leçon » sends it (with the score).
// Mel, 2026-10-05 — the last card: a "known" the QCM contradicts is said so
// before it's sent, and the evenings in a row once finished.
export function EveningTag({
  lesson,
  lang,
  picked,
  onGoToQuestions,
}: {
  lesson: TechLesson;
  lang: LessonLang;
  picked: Picked;
  onGoToQuestions?: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const tagLesson = useTagLesson();
  const streak = useLessonStreak();
  const [sent, setSent] = useState<Familiarity | null>(null);
  const [nextComing, setNextComing] = useState<'soon' | 'later' | null>(null);
  const current = sent ?? lesson.familiarity ?? null;
  const [choice, setChoice] = useState<Familiarity | null>(current);
  const score = eveningScore(lesson, picked);
  const allAnswered = lesson.evening.length === 0 || score !== null;
  const corrected = choice ? effectiveFamiliarity(choice, score) : null;
  const canFinish = choice !== null && choice !== current && (current !== null || allAnswered);

  useEffect(() => {
    if (nextComing !== 'soon') return undefined;
    const timers = NEXT_LESSON_RECHECKS_MS.map((delay) =>
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['learning'] }), delay),
    );
    return () => timers.forEach(clearTimeout);
  }, [nextComing, queryClient]);

  const finish = () => {
    if (!canFinish || choice === null || corrected === null) return;
    tagLesson.mutate(
      { id: lesson.id, tag: { familiarity: choice, score } },
      {
        onSuccess: () => {
          setSent(corrected);
          setChoice(corrected);
          setNextComing(corrected === 'known' ? (canReachPc() ? 'soon' : 'later') : null);
        },
      },
    );
  };

  const soft = { color: theme.colors.inkSecondary };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, soft]}>{L().savoir.check.knewIt}</Text>
      {score ? (
        <Text style={[styles.hint, soft]}>
          {L().savoir.labels.mcqScore(score.right, score.total)}
        </Text>
      ) : null}
      <View style={styles.tags} accessibilityRole="radiogroup">
        {tags().map(({ value, label }) => {
          const selected = value === choice;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              disabled={tagLesson.isPending}
              onPress={() => setChoice(value)}
              style={[
                styles.tag,
                selected
                  ? { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent }
                  : { borderColor: theme.colors.borderHairline },
              ]}
            >
              <Text
                style={[styles.tagText, { color: selected ? theme.colors.accentForeground : theme.colors.inkPrimary }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {canFinish && corrected !== choice ? (
        <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>{L().savoir.check.qcmSays}</Text>
      ) : null}
      {canFinish ? (
        <Pressable
          accessibilityRole="button"
          disabled={tagLesson.isPending}
          onPress={finish}
          style={[styles.finish, { backgroundColor: theme.colors.accent }, tagLesson.isPending && styles.pending]}
        >
          <Text style={[styles.finishText, { color: theme.colors.accentForeground }]}>
            {current ? L().common.save : L().savoir.check.finish}
          </Text>
        </Pressable>
      ) : current === null ? (
        <View style={styles.missing}>
          <Text style={[styles.hint, soft]}>
            {!allAnswered && choice === null
              ? L().savoir.check.answerAndTell
              : !allAnswered
                ? L().savoir.check.answerAll
                : L().savoir.check.tell}
          </Text>
          {!allAnswered && onGoToQuestions ? (
            <Pressable accessibilityRole="button" onPress={onGoToQuestions}>
              <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().savoir.check.goToQuestions}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {tagLesson.isError ? (
        <Text style={[styles.hint, { color: theme.colors.danger }]}>{L().savoir.check.notSaved}</Text>
      ) : null}
      {current ? (
        <Text style={[styles.done, { color: theme.colors.successText }]}>
          {L().savoir.check.finished(L().savoir.check.after[current])}
        </Text>
      ) : null}
      {current && streak > 0 ? (
        <View style={[styles.streak, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Icon name="flame" size={18} color={theme.colors.accentText} />
          <Text style={[styles.streakText, { color: theme.colors.inkPrimary }]}>
            {streak} soir{streak > 1 ? 's' : ''} d'affilée
          </Text>
        </View>
      ) : null}
      {/* Mel, 2026-10-05 — the AI test: its verdict decides when it comes back. */}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/learning/test', params: { id: lesson.id, lang } })}
        style={[styles.test, { borderColor: theme.colors.accent }]}
      >
        <Text style={[styles.testText, { color: theme.colors.accentText }]}>{L().savoir.check.testMe}</Text>
        <Text style={[styles.hint, soft]}>{L().savoir.check.testHint}</Text>
      </Pressable>
      {nextComing === 'soon' ? (
        <Text style={[styles.hint, soft]}>{L().savoir.check.nextSoon}</Text>
      ) : nextComing === 'later' ? (
        <Text style={[styles.hint, soft]}>{L().savoir.check.nextWhenPc}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32 },
  question: { gap: 6, marginBottom: 6 },
  questionText: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  choice: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  choiceText: { fontSize: 14, lineHeight: 20 },
  verdict: { fontSize: 13 },
  score: { fontSize: 14, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  tagText: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 19 },
  missing: { gap: 6 },
  link: { fontSize: 14, fontWeight: '600', paddingVertical: 4 },
  finish: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  finishText: { fontSize: 16, fontWeight: '700' },
  pending: { opacity: 0.6 },
  done: { fontSize: 14, fontWeight: '600' },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  streakText: { fontSize: 14, fontWeight: '700' },
  test: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2, marginTop: 6 },
  testText: { fontSize: 15, fontWeight: '700' },
});
