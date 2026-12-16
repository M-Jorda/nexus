import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import type { AskNexusAnswer, LessonLang } from '@nexus/types';
import { AI_BY, type AiRoute } from '../../src/ai/ai-route';
import { useAskNexus } from '../../src/hooks/useLearning';
import { LessonBody } from '../../src/components/learning/LessonBody';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';

// Mel, 2026-09-28 — ask anything about NEXUS: answered from its real files,
// with the files it rests on. Mel, 2026-10-05 — PC off, from the lessons on
// the phone (Gemini); each answer says who gave it. Mel, 2026-10-10 — « dans
// la leçon, parler directement avec l'IA pour approfondir la notion »:
// opened from a lesson, every question carries its concept.
export default function AskScreen() {
  const theme = useTheme();
  const { about } = useLocalSearchParams<{ about?: string }>();
  const ask = useAskNexus();
  const [question, setQuestion] = useState('');
  const [lang, setLang] = useState<LessonLang>('en');
  const [history, setHistory] = useState<Array<{ question: string; reply: AskNexusAnswer & { by: AiRoute } }>>([]);
  const ink = { color: theme.colors.inkPrimary };
  const soft = { color: theme.colors.inkSecondary };

  function send(): void {
    const text = question.trim();
    if (text.length < 3 || ask.isPending) return;
    ask.mutate(
      { question: about ? `About the concept « ${about} »: ${text}` : text, lang },
      {
        onSuccess: (reply) => {
          setHistory([{ question: text, reply }, ...history]);
          setQuestion('');
        },
      },
    );
  }

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {about ? <Text style={[styles.about, ink]}>{L().savoir.more.about(about)}</Text> : null}
      <View style={styles.row}>
        <Text style={[styles.hint, soft]}>{L().savoir.more.answerIn}</Text>
        {(['en', 'fr'] as const).map((code) => (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ selected: lang === code }}
            onPress={() => setLang(code)}
            style={[
              styles.lang,
              { borderColor: theme.colors.borderHairline },
              lang === code && { backgroundColor: theme.colors.accent },
            ]}
          >
            <Text
              style={{
                color: lang === code ? theme.colors.accentForeground : theme.colors.inkPrimary,
                fontWeight: '700',
              }}
            >
              {code.toUpperCase()}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        value={question}
        onChangeText={setQuestion}
        multiline
        placeholder={
          lang === 'en'
            ? 'How does an offline dictation reach the graph?'
            : 'Comment une dictée hors ligne arrive-t-elle jusqu’au graphe ?'
        }
        placeholderTextColor={theme.colors.inkDisabled}
        style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
      />
      <Pressable
        accessibilityRole="button"
        disabled={ask.isPending || question.trim().length < 3}
        style={[
          styles.send,
          { backgroundColor: theme.colors.accent },
          (ask.isPending || question.trim().length < 3) && styles.disabled,
        ]}
        onPress={send}
      >
        <Text style={[styles.sendText, { color: theme.colors.accentForeground }]}>
          {ask.isPending ? L().savoir.more.searching : L().savoir.test.ask}
        </Text>
      </Pressable>
      {ask.isError ? (
        <Text style={{ color: theme.colors.danger }}>
          {ask.error instanceof Error ? ask.error.message : L().savoir.more.askFailed}
        </Text>
      ) : null}
      {history.map((entry, index) => (
        <View
          key={index}
          style={[
            styles.card,
            { borderColor: theme.colors.borderHairline, backgroundColor: theme.colors.surfaceRaised },
          ]}
        >
          <Text style={[styles.question, ink]}>{entry.question}</Text>
          <Text style={[styles.sources, soft]}>
            {L().savoir.labels.answerBy(AI_BY[entry.reply.by])}
            {entry.reply.by === 'gemini' ? L().savoir.more.fromLessons : ''}
          </Text>
          <LessonBody body={entry.reply.answer} terms={[]} lang={lang} />
          {entry.reply.sources.length > 0 ? (
            <Text style={[styles.sources, soft]}>Sources : {entry.reply.sources.join(' · ')}</Text>
          ) : null}
        </View>
      ))}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  about: { fontSize: 17, fontWeight: '800' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hint: { fontSize: 13 },
  lang: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 90, textAlignVertical: 'top', fontSize: 15 },
  send: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  question: { fontSize: 16, fontWeight: '700' },
  sources: { fontSize: 12 },
});

// Mel, 2026-10-05 — an error here shows itself instead of closing the app.
export { ScreenError as ErrorBoundary } from '../../src/components/ui/ScreenError';
