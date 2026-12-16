import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Familiarity, LessonLang } from '@nexus/types';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { LessonBody } from '../../src/components/learning/LessonBody';
import { aiRoute, AiOfflineError, type AiRoute } from '../../src/ai/ai-route';
import { ANSWERED_BY, type AiAnswerer } from '../../src/ai/ai-json';
import { useLesson, useRecordTest } from '../../src/hooks/useLearning';
import { useAnswerDictation } from '../../src/lib/answer-dictation';
import {
  explore,
  gradeAnswer,
  itemScore,
  qcmFor,
  testQuestions,
  testVerdict,
  type Exchange,
  type TestItem,
  type Verdict,
} from '../../src/learning/lesson-test';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { formatNumber } from '../../src/i18n/format';

type Stage = 'start' | 'loading' | 'answer' | 'grading' | 'graded' | 'qcm-loading' | 'qcm' | 'done';

// Read when shown, in the language in use.
const verdictLabel = (verdict: Verdict): string => L().savoir.test.verdicts[verdict];
const outcomeLabel = (familiarity: Familiarity): string => L().savoir.test.outcomes[familiarity];

const message = (err: unknown) => (err instanceof Error ? err.message : L().savoir.test.noAnswer);

// Mel, 2026-10-05 — the lesson test (src/learning/lesson-test.ts): a few
// open questions answered in Mel's own words, typed or spoken; "Je ne sais
// pas" → a QCM explained afterwards; the notion explored freely; the verdict
// moves the concept. Claude through the PC, else Gemini from the phone.
export default function LessonTestScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, lang: langParam } = useLocalSearchParams<{ id: string; lang?: string }>();
  const lang: LessonLang = langParam === 'fr' ? 'fr' : 'en';
  const { data: lesson, isLoading } = useLesson(id ?? '');
  const record = useRecordTest();
  const [route, setRoute] = useState<AiRoute | null>(null);
  const [stage, setStage] = useState<Stage>('start');
  const [items, setItems] = useState<TestItem[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [spoken, setSpoken] = useState(false);
  const [by, setBy] = useState<AiAnswerer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState('');
  const [exploring, setExploring] = useState(false);
  const dictation = useAnswerDictation(lang, (text) => {
    setAnswer(text);
    setSpoken(true);
  });

  useEffect(() => {
    void aiRoute().then(setRoute);
  }, []);

  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  if (isLoading) return null;
  if (!lesson) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.surfaceBase }]}>
        <Text style={[styles.text, soft]}>{L().savoir.test.notFound}</Text>
      </View>
    );
  }

  const item = items[index];
  const update = (patch: Partial<TestItem>) =>
    setItems((previous) => previous.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));

  async function begin(): Promise<void> {
    setError(null);
    setStage('loading');
    try {
      const reply = await testQuestions(lesson!, lang);
      setItems(reply.value);
      setBy(reply.by);
      setIndex(0);
      setStage('answer');
    } catch (err) {
      setError(message(err));
      setStage('start');
      if (err instanceof AiOfflineError) setRoute('offline');
    }
  }

  async function submit(): Promise<void> {
    if (!item || !answer.trim()) return;
    if (dictation.listening) dictation.stop();
    setError(null);
    setStage('grading');
    try {
      const reply = await gradeAnswer(lesson!, item, answer.trim(), spoken, lang);
      update({ answer: answer.trim(), spoken, ...reply.value });
      setBy(reply.by);
      setStage('graded');
    } catch (err) {
      setError(message(err));
      setStage('answer');
    }
  }

  async function dontKnow(): Promise<void> {
    if (!item) return;
    if (dictation.listening) dictation.stop();
    setError(null);
    setStage('qcm-loading');
    try {
      const reply = await qcmFor(lesson!, item, lang);
      update({ qcm: reply.value });
      setBy(reply.by);
      setStage('qcm');
    } catch (err) {
      setError(message(err));
      setStage('answer');
    }
  }

  function next(): void {
    setAnswer('');
    setSpoken(false);
    setError(null);
    if (index < items.length - 1) {
      setIndex(index + 1);
      setStage('answer');
      return;
    }
    setStage('done');
    record.mutate({ id: lesson!.id, familiarity: testVerdict(items).familiarity });
  }

  async function toggleMic(): Promise<void> {
    if (dictation.listening) {
      dictation.stop();
      return;
    }
    if (!(await dictation.start(answer))) setError(L().savoir.test.noDictation);
  }

  async function ask(): Promise<void> {
    const question = draft.trim();
    if (question.length < 3 || exploring) return;
    setExploring(true);
    try {
      const reply = await explore(lesson!, exchanges, question, lang);
      setExchanges([...exchanges, { question, answer: reply.value }]);
      setBy(reply.by);
      setDraft('');
    } catch (err) {
      setError(message(err));
    } finally {
      setExploring(false);
    }
  }

  const button = (label: string, onPress: () => void, options: { primary?: boolean; disabled?: boolean } = {}) => (
    <Pressable
      accessibilityRole="button"
      disabled={options.disabled}
      onPress={onPress}
      style={[
        styles.button,
        options.primary
          ? { backgroundColor: theme.colors.accent }
          : { borderWidth: 1, borderColor: theme.colors.accent },
        options.disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          { color: options.primary ? theme.colors.accentForeground : theme.colors.accentText },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  const busy = stage === 'loading' || stage === 'grading' || stage === 'qcm-loading';
  const result = stage === 'done' ? testVerdict(items) : null;

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.concept, soft]}>
        {lesson.conceptTitle} · {L().savoir.test.lessonIn(lang !== 'fr')}
        {by ? ` · ${ANSWERED_BY[by]}` : ''}
      </Text>
      <Text style={[styles.title, ink]} accessibilityRole="header">
        {lesson[lang].title}
      </Text>

      {stage === 'start' ? (
        <View style={styles.block}>
          <Text style={[styles.text, ink]}>{items.length === 0 ? L().savoir.test.intro : ''}</Text>
          {route === 'offline' ? (
            <Text style={[styles.text, { color: theme.colors.danger }]}>
              {new AiOfflineError('no_network').message} {L().savoir.test.offlineQcm}
            </Text>
          ) : null}
          {button(L().savoir.test.start, () => void begin(), { primary: true, disabled: route === 'offline' })}
        </View>
      ) : null}

      {busy ? (
        <View style={styles.row}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text style={[styles.text, soft]}>
            {stage === 'loading'
              ? L().savoir.test.preparing
              : stage === 'grading'
                ? L().savoir.test.grading
                : L().savoir.test.qcmComing}
          </Text>
        </View>
      ) : null}

      {item && stage !== 'start' && stage !== 'loading' && stage !== 'done' ? (
        <View style={styles.block}>
          <Text style={[styles.step, soft]}>
            QUESTION {index + 1}/{items.length}
          </Text>
          <Text style={[styles.question, ink]}>{item.question}</Text>

          {stage === 'answer' || stage === 'grading' || stage === 'qcm-loading' ? (
            <>
              <TextField
                value={answer}
                onChangeText={setAnswer}
                editable={!busy}
                multiline
                placeholder={lang === 'fr' ? 'Ta réponse, avec tes mots…' : 'Your answer, in your own words…'}
                placeholderTextColor={theme.colors.inkDisabled}
                style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
              />
              <View style={styles.row}>
                <View style={styles.flex}>
                  {button(
                    dictation.listening ? L().savoir.test.stop : L().savoir.test.dictate,
                    () => void toggleMic(),
                    { disabled: busy },
                  )}
                </View>
                <View style={styles.flex}>
                  {button(L().savoir.test.submit, () => void submit(), {
                    primary: true,
                    disabled: busy || !answer.trim(),
                  })}
                </View>
              </View>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void dontKnow()}>
                <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().savoir.test.dontKnow}</Text>
              </Pressable>
            </>
          ) : null}

          {stage === 'graded' && item.verdict ? (
            <View style={styles.block}>
              <Text style={[styles.mine, soft]}>« {item.answer} »</Text>
              <Text
                style={[
                  styles.verdict,
                  {
                    color:
                      item.verdict === 'right'
                        ? theme.colors.successText
                        : item.verdict === 'partial'
                          ? theme.colors.accentText
                          : theme.colors.danger,
                  },
                ]}
              >
                {verdictLabel(item.verdict)}
              </Text>
              <LessonBody body={item.feedback ?? ''} terms={lesson.terms} lang={lang} />
              {button(index < items.length - 1 ? L().savoir.test.next : L().savoir.test.result, next, {
                primary: true,
              })}
            </View>
          ) : null}

          {stage === 'qcm' && item.qcm ? (
            <View style={styles.block}>
              <Text style={[styles.question, ink]}>{item.qcm.question}</Text>
              {item.qcm.choices.map((label, choice) => {
                const revealed = item.qcmPicked !== undefined;
                const colour = !revealed
                  ? theme.colors.borderHairline
                  : choice === item.qcm!.answerIndex
                    ? theme.colors.success
                    : choice === item.qcmPicked
                      ? theme.colors.danger
                      : theme.colors.borderHairline;
                return (
                  <Pressable
                    key={`${choice}-${label}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: choice === item.qcmPicked, disabled: revealed }}
                    disabled={revealed}
                    onPress={() => update({ qcmPicked: choice })}
                    style={[
                      styles.choice,
                      { borderColor: colour, borderWidth: revealed && colour !== theme.colors.borderHairline ? 2 : 1 },
                    ]}
                  >
                    <Text style={[styles.text, ink]}>{label}</Text>
                  </Pressable>
                );
              })}
              {item.qcmPicked !== undefined ? (
                <>
                  <LessonBody body={item.qcm.explanation} terms={lesson.terms} lang={lang} />
                  {button(index < items.length - 1 ? L().savoir.test.next : L().savoir.test.result, next, {
                    primary: true,
                  })}
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {result ? (
        <View
          style={[
            styles.card,
            { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
          ]}
        >
          <Text style={[styles.step, soft]}>{L().savoir.test.resultTitle(Math.round(result.ratio * 100))}</Text>
          <Text style={[styles.question, ink]}>{outcomeLabel(result.familiarity)}</Text>
          {items.map((entry, position) => (
            <Text key={position} style={[styles.text, soft]}>
              {position + 1}. {entry.qcm ? 'QCM' : entry.verdict ? verdictLabel(entry.verdict) : '—'} ·{' '}
              {L().savoir.test.points(formatNumber(itemScore(entry), Number.isInteger(itemScore(entry)) ? 0 : 1))}
            </Text>
          ))}
          {record.isError ? (
            <Text style={[styles.text, { color: theme.colors.danger }]}>{L().savoir.test.notSaved}</Text>
          ) : null}
          {button(L().savoir.test.back, () => router.back())}
        </View>
      ) : null}

      {error ? <Text style={[styles.text, { color: theme.colors.danger }]}>{error}</Text> : null}

      {route !== 'offline' ? (
        <View style={styles.block}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: exploreOpen }}
            onPress={() => setExploreOpen(!exploreOpen)}
          >
            <Text style={[styles.link, { color: theme.colors.accentText }]}>
              {exploreOpen ? L().savoir.test.closeExplore : L().savoir.test.explore}
            </Text>
          </Pressable>
          {exploreOpen ? (
            <>
              {exchanges.map((turn, position) => (
                <View
                  key={position}
                  style={[
                    styles.card,
                    { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
                  ]}
                >
                  <Text style={[styles.mine, ink]}>{turn.question}</Text>
                  <LessonBody body={turn.answer} terms={lesson.terms} lang={lang} />
                </View>
              ))}
              <TextField
                value={draft}
                onChangeText={setDraft}
                multiline
                placeholder={lang === 'fr' ? 'Pose ta question sur la notion…' : 'Ask about the notion…'}
                placeholderTextColor={theme.colors.inkDisabled}
                style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
              />
              {button(exploring ? L().savoir.test.answering : L().savoir.test.ask, () => void ask(), {
                disabled: exploring || draft.trim().length < 3,
              })}
            </>
          ) : null}
        </View>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  concept: { fontSize: 12 },
  title: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
  block: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  text: { fontSize: 15, lineHeight: 22 },
  step: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32 },
  question: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  mine: { fontSize: 14, fontStyle: 'italic', lineHeight: 20 },
  verdict: { fontSize: 16, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 110, textAlignVertical: 'top', fontSize: 15 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  link: { fontSize: 15, fontWeight: '600', paddingVertical: 6 },
  choice: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
