import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../ui/TextField';
import { useRouter } from 'expo-router';
import { promptName, type Familiarity, type LessonLang, type TechLesson } from '@nexus/types';
import { aiJson } from '../../ai/ai-json';
import { useTagLesson } from '../../hooks/useLearning';
import { myFirstName } from '../../lib/user-name';
import { useTheme } from '../../theme/useTheme';
import { L } from '../../i18n';
import { answerIn } from '../../i18n/ai-language';

type Verdict = 'understood' | 'partial' | 'not_yet';

const FAMILIARITY: Record<Verdict, Familiarity> = { understood: 'known', partial: 'some', not_yet: 'new' };
// Read when shown, in the language in use.
const verdictLabel = (verdict: Verdict): string => L().savoir.check.verdicts[verdict];
const after = (familiarity: Familiarity): string => L().savoir.check.after[familiarity];
const MIN_CHARS = 40;
const LESSON_CHARS = 4_000;

async function judge(lesson: TechLesson, explanation: string): Promise<{ verdict: Verdict; feedback: string } | null> {
  const who = promptName(await myFirstName());
  const { value } = await aiJson(
    `Notion : « ${lesson.conceptTitle} » (niveau ${lesson.level}).
Ce que dit la leçon :
${lesson.en.summary ?? ''}
${lesson.en.body.slice(0, LESSON_CHARS)}

Explication de ${who}, avec ses mots :
${explanation}

Juge si la notion est comprise : "understood" (l'idée essentielle est juste et dite avec ses mots, même simplement), "partial" (une partie juste, un point important manque ou est flou), "not_yet" (faux, hors sujet, ou trop vague pour le dire). Puis "feedback" : 2 ou 3 phrases, en tutoyant — ce qui est juste, puis ce qui manque ou est faux, concrètement. Aucun accord masculin ou féminin qui se rapporte à ${who}.
${answerIn()}`,
    'Tu es un professeur d’informatique bienveillant et exigeant : tu valides la compréhension, pas le vocabulaire récité.',
    {
      type: 'OBJECT',
      properties: {
        verdict: { type: 'STRING', enum: ['understood', 'partial', 'not_yet'] },
        feedback: { type: 'STRING' },
      },
      required: ['verdict', 'feedback'],
    },
  );
  const answer = (value ?? {}) as { verdict?: unknown; feedback?: unknown };
  if (answer.verdict !== 'understood' && answer.verdict !== 'partial' && answer.verdict !== 'not_yet') return null;
  return { verdict: answer.verdict, feedback: typeof answer.feedback === 'string' ? answer.feedback.trim() : '' };
}

// Mel, 2026-10-10 — « finis les QCM, je peux choisir la bonne réponse sans
// lire les questions… une note écrite ou vocale à la fin, pour que l'IA la
// valide ou non. L'IA juge si le sujet est compris ou pas suffisamment »:
// Mel explains the concept (the keyboard's microphone dictates); the AI's
// verdict tags the lesson as the old tag did (known / some / new), and
// « Approfondir » opens a talk on the concept.
export function ExplainCheck({ lesson }: { lesson: TechLesson; lang: LessonLang }) {
  const theme = useTheme();
  const router = useRouter();
  const tagLesson = useTagLesson();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ verdict: Verdict; feedback: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = result ? FAMILIARITY[result.verdict] : lesson.familiarity;
  const canSend = text.trim().length >= MIN_CHARS && !busy;

  async function send(): Promise<void> {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    try {
      const judged = await judge(lesson, text.trim());
      if (!judged) throw new Error('verdict');
      setResult(judged);
      tagLesson.mutate({ id: lesson.id, tag: { familiarity: FAMILIARITY[judged.verdict], score: null } });
    } catch {
      setError(L().savoir.check.aiFailed);
    } finally {
      setBusy(false);
    }
  }

  const deepen = (
    <Pressable
      accessibilityRole="button"
      style={[styles.secondary, { borderColor: theme.colors.accent }]}
      onPress={() => router.push({ pathname: '/learning/ask', params: { about: lesson.conceptTitle } })}
    >
      <Text style={[styles.secondaryText, { color: theme.colors.accentText }]}>{L().savoir.check.deepen}</Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <Text style={[styles.section, { color: theme.colors.inkSecondary }]}>{L().savoir.check.explainTitle}</Text>
      {result ? (
        <View style={[styles.result, { backgroundColor: theme.colors.surfaceOverlay }]}>
          <Text
            style={[
              styles.verdict,
              {
                color:
                  result.verdict === 'understood'
                    ? theme.colors.successText
                    : result.verdict === 'partial'
                      ? theme.colors.warning
                      : theme.colors.danger,
              },
            ]}
          >
            {verdictLabel(result.verdict)}
          </Text>
          {result.feedback ? (
            <Text style={[styles.body, { color: theme.colors.inkPrimary }]}>{result.feedback}</Text>
          ) : null}
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{after(FAMILIARITY[result.verdict])}</Text>
          {result.verdict !== 'understood' ? (
            <Pressable accessibilityRole="button" onPress={() => setResult(null)}>
              <Text style={[styles.link, { color: theme.colors.accentText }]}>{L().savoir.check.retryExplain}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          {done ? (
            <Text style={[styles.hint, { color: theme.colors.successText }]}>
              {L().savoir.check.alreadyDone(after(done))}
            </Text>
          ) : null}
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
            {L().savoir.misc.explainHint}
          </Text>
          <TextField
            accessibilityLabel={L().savoir.check.explainLabel}
            multiline
            value={text}
            onChangeText={setText}
            placeholder={L().savoir.check.explainPlaceholder}
            placeholderTextColor={theme.colors.inkDisabled}
            style={[styles.input, { borderColor: theme.colors.borderHairline, color: theme.colors.inkPrimary }]}
            textAlignVertical="top"
          />
          {error ? <Text style={[styles.hint, { color: theme.colors.danger }]}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={!canSend}
            style={[styles.primary, { backgroundColor: theme.colors.accent }, !canSend && styles.disabled]}
            onPress={() => void send()}
          >
            {busy ? (
              <ActivityIndicator color={theme.colors.accentForeground} />
            ) : (
              <Text style={[styles.primaryText, { color: theme.colors.accentForeground }]}>
                {L().savoir.check.validate}
              </Text>
            )}
          </Pressable>
        </>
      )}
      {deepen}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  hint: { fontSize: 13, lineHeight: 19 },
  body: { fontSize: 15, lineHeight: 22 },
  input: { minHeight: 140, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 21 },
  primary: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  secondary: { minHeight: 46, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '700' },
  result: { borderRadius: 12, padding: 12, gap: 8 },
  verdict: { fontSize: 18, fontWeight: '800' },
  link: { fontSize: 14, fontWeight: '600', paddingVertical: 4 },
});
