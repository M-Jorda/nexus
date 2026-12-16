import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import type { LessonLang, TechQuizAnswer, TechQuizQuestion } from '@nexus/types';
import { useQuiz, useSubmitQuiz } from '../../src/hooks/useLearning';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-28 — the Sunday quiz: each question in English (French on
// demand), answered in the language it's shown in; results with feedback.
export default function QuizScreen() {
  const theme = useTheme();
  const { data: quiz, isLoading, isError } = useQuiz();
  const submit = useSubmitQuiz();
  const [langs, setLangs] = useState<Record<string, LessonLang>>({});
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  if (isLoading) return null;
  if (isError || !quiz) {
    return (
      <View style={styles.center}>
        <Text style={[styles.text, soft]}>{isError ? L().savoir.more.quizFromPc : L().savoir.more.noQuiz}</Text>
      </View>
    );
  }

  const langOf = (question: TechQuizQuestion): LessonLang => langs[question.id] ?? 'en';
  const answered = (question: TechQuizQuestion) =>
    question.type === 'choice' ? choices[question.id] !== undefined : (texts[question.id] ?? '').trim().length > 0;
  const complete = quiz.questions.every(answered);

  function send(): void {
    if (!quiz || !complete) return;
    const answers: TechQuizAnswer[] = quiz.questions.map((question) => ({
      questionId: question.id,
      lang: langOf(question),
      ...(question.type === 'choice' ? { choiceIndex: choices[question.id] } : { text: texts[question.id] }),
    }));
    submit.mutate(
      { id: quiz.id, answers },
      { onError: () => Alert.alert(L().common.error, L().savoir.more.sendFailed) },
    );
  }

  if (quiz.results) {
    const score = quiz.results.filter((result) => result.correct).length;
    return (
      <KeyboardAwareScrollView
        style={{ backgroundColor: theme.colors.surfaceBase }}
        contentContainerStyle={styles.content}
      >
        <Text style={[styles.score, ink]}>
          {score} / {quiz.results.length} bonnes réponses
        </Text>
        {quiz.questions.map((question) => {
          const result = quiz.results!.find((row) => row.questionId === question.id);
          if (!result) return null;
          return (
            <View key={question.id} style={[styles.card, { borderColor: theme.colors.borderHairline }]}>
              <Text style={[styles.question, ink]}>{question[result.lang].question}</Text>
              <Text style={[styles.text, soft]}>{result.answer || '—'}</Text>
              <Text style={[styles.verdict, { color: result.correct ? theme.colors.accentText : theme.colors.danger }]}>
                {result.correct ? '✓' : '✗'} {result.feedback}
              </Text>
            </View>
          );
        })}
      </KeyboardAwareScrollView>
    );
  }

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {quiz.questions.map((question, index) => {
        const lang = langOf(question);
        const shown = question[lang];
        return (
          <View key={question.id} style={[styles.card, { borderColor: theme.colors.borderHairline }]}>
            <View style={styles.head}>
              <Text style={[styles.number, soft]}>
                {index + 1} / {quiz.questions.length}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={lang === 'en' ? 'Afficher en français' : 'Show in English'}
                onPress={() => setLangs({ ...langs, [question.id]: lang === 'en' ? 'fr' : 'en' })}
              >
                <Text style={[styles.lang, { color: theme.colors.accentText }]}>
                  {lang === 'en' ? 'EN → FR' : 'FR → EN'}
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.question, ink]}>{shown.question}</Text>
            {question.type === 'choice' ? (
              (shown.choices ?? []).map((choice, choiceIndex) => {
                const selected = choices[question.id] === choiceIndex;
                return (
                  <Pressable
                    key={choiceIndex}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setChoices({ ...choices, [question.id]: choiceIndex })}
                    style={[
                      styles.choice,
                      { borderColor: selected ? theme.colors.accent : theme.colors.borderHairline },
                      selected && { backgroundColor: theme.colors.surfaceOverlay },
                    ]}
                  >
                    <Text style={[styles.text, ink]}>{choice}</Text>
                  </Pressable>
                );
              })
            ) : (
              <TextField
                value={texts[question.id] ?? ''}
                onChangeText={(text) => setTexts({ ...texts, [question.id]: text })}
                multiline
                placeholder={lang === 'en' ? 'Your answer, in English' : 'Ta réponse, en français'}
                placeholderTextColor={theme.colors.inkDisabled}
                accessibilityLabel={shown.question}
                style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
              />
            )}
          </View>
        );
      })}
      <Pressable
        accessibilityRole="button"
        disabled={!complete || submit.isPending}
        style={[
          styles.primary,
          { backgroundColor: theme.colors.accent },
          (!complete || submit.isPending) && styles.disabled,
        ]}
        onPress={send}
      >
        <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
          {submit.isPending
            ? L().savoir.more.grading
            : complete
              ? L().savoir.more.sendAnswers
              : L().savoir.more.answerAll}
        </Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  text: { fontSize: 15, lineHeight: 22 },
  score: { fontSize: 22, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  number: { fontSize: 12, fontWeight: '700' },
  lang: { fontSize: 13, fontWeight: '700' },
  question: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  choice: { borderWidth: 1, borderRadius: 10, padding: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, minHeight: 100, textAlignVertical: 'top', fontSize: 15 },
  verdict: { fontSize: 14, lineHeight: 20 },
  primary: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
