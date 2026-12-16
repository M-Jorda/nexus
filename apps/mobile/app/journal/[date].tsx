import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../../src/components/ui/TextField';
import { KeyboardAwareScrollView } from '../../src/components/ui/Keyboard';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { JOURNAL_INTRO, MOOD_EMOJIS, type JournalAnswer } from '@nexus/types';
import { journalApi } from '../../src/api/journal.api';
import { routed } from '../../src/ai/ai-route';
import { questionsHere } from '../../src/ai/journal-here';
import { todayDateKey } from '../../src/lib/format';
import { journalDayLabel } from '../../src/lib/journal-format';
import { addDaysKey } from '../../src/lib/week';
import {
  getJournalEntry,
  journalPagesBefore,
  listJournalEntries,
  saveJournalEntry,
} from '../../src/offline/journal-repo';
import { examenNoteOf } from '../../src/offline/voies-repo';
import { useTheme } from '../../src/theme/useTheme';
import { L } from '../../src/i18n';
import { localJournalTheme } from '../../src/lib/journal-theme';

// Tonight's questions, from the theme and the day: the PC's (Claude first),
// else Gemini from the phone (Mel, 2026-10-12: nothing waits for the PC),
// else — no network — the theme's own.
async function questionsFor(
  date: string,
): Promise<{ theme: string; intro: string | null; questions: string[]; adapted: boolean }> {
  const before = await journalPagesBefore(date);
  const theme = localJournalTheme(date, before);
  const intro = before < JOURNAL_INTRO.length ? L().journal.intro(before + 1, JOURNAL_INTRO.length) : null;
  try {
    const { value: answer } = await routed(
      () => journalApi.prompts(date),
      () => questionsHere(date),
    );
    return { theme: theme.title, intro, questions: answer.questions, adapted: true };
  } catch {
    return { theme: theme.title, intro, questions: theme.questions, adapted: false };
  }
}

// Mel, 2026-10-06 — a page of the journal: the mood, tonight's guided
// questions (the theme of the weekday, or the introduction the first week,
// and the day itself), free writing, and what was written that day a week,
// a month, a year ago. Saved on the phone on every field left, synced.
export default function JournalPageScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ date?: string }>();
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayDateKey();

  const { data: page, isLoading } = useQuery({
    queryKey: ['journal', 'entry', date],
    queryFn: () => getJournalEntry(date),
  });
  const savedQuestions = page?.answers?.map((item) => item.question) ?? [];
  // Asked only when the page holds no questions yet: once written, a page
  // keeps its own.
  const { data: guide, isFetching: guiding } = useQuery({
    queryKey: ['journal', 'prompts', date],
    queryFn: () => questionsFor(date),
    enabled: !isLoading && savedQuestions.length === 0,
    staleTime: Infinity,
    retry: false,
  });
  const { data: pages = [] } = useQuery({ queryKey: ['journal', 'list'], queryFn: listJournalEntries });
  // Mel, 2026-10-10: the examen's answer of that evening (filed under « Pour NEXUS »).
  const { data: examenNote } = useQuery({ queryKey: ['journal', 'examen', date], queryFn: () => examenNoteOf(date) });

  const [answers, setAnswers] = useState<JournalAnswer[] | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const dirty = useRef(false);
  const latest = useRef<{ answers: JournalAnswer[]; content: string }>({ answers: [], content: '' });

  const questions = savedQuestions.length ? savedQuestions : (guide?.questions ?? []);
  const shownAnswers: JournalAnswer[] =
    answers ??
    questions.map((question) => ({
      question,
      answer: page?.answers?.find((item) => item.question === question)?.answer ?? '',
    }));
  const shownContent = content ?? page?.content ?? '';
  const shownMood = mood ?? page?.mood ?? null;
  latest.current = { answers: shownAnswers, content: shownContent };

  async function save(): Promise<void> {
    if (!dirty.current) return;
    dirty.current = false;
    await saveJournalEntry(date, { answers: latest.current.answers, content: latest.current.content });
    await queryClient.invalidateQueries({ queryKey: ['journal'] });
  }

  // Leaving the page keeps what was typed.
  useEffect(
    () => () => {
      void save();
    },
    [],
  );

  function chooseMood(value: number): void {
    setMood(value);
    void saveJournalEntry(date, { mood: value }).then(() => queryClient.invalidateQueries({ queryKey: ['journal'] }));
  }

  const echoes = [
    { label: L().journal.weekAgo, day: addDaysKey(date, -7) },
    { label: L().journal.monthAgo, day: addDaysKey(date, -30) },
    { label: L().journal.yearAgo, day: addDaysKey(date, -365) },
  ]
    .map((echo) => ({ ...echo, page: pages.find((other) => other.date === echo.day) }))
    .filter((echo) => echo.page && (echo.page.content.trim() || echo.page.answers?.some((item) => item.answer.trim())));

  const field = (value: string, onChange: (text: string) => void, placeholder: string, label: string) => (
    <TextField
      accessibilityLabel={label}
      value={value}
      onChangeText={(text) => {
        dirty.current = true;
        onChange(text);
      }}
      onBlur={() => void save()}
      placeholder={placeholder}
      placeholderTextColor={theme.colors.inkDisabled}
      multiline
      textAlignVertical="top"
      style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
    />
  );

  return (
    <>
      <Stack.Screen options={{ title: journalDayLabel(date) }} />
      <KeyboardAwareScrollView
        style={{ backgroundColor: theme.colors.surfaceBase }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View>
          <Text style={[styles.theme, { color: theme.colors.accentText }]}>
            {(
              guide?.theme ?? localJournalTheme(date, pages.filter((other) => other.date < date).length).title
            ).toUpperCase()}
          </Text>
          {guide?.intro ? <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{guide.intro}</Text> : null}
        </View>

        <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().journal.mood}</Text>
        <View style={styles.moods}>
          {MOOD_EMOJIS.map((emoji, index) => (
            <Pressable
              key={emoji}
              accessibilityRole="radio"
              accessibilityState={{ selected: shownMood === index + 1 }}
              accessibilityLabel={L().journal.moodLabel(index + 1)}
              style={[
                styles.mood,
                { borderColor: theme.colors.borderHairline },
                shownMood === index + 1 && {
                  borderColor: theme.colors.accent,
                  backgroundColor: theme.colors.surfaceOverlay,
                },
              ]}
              onPress={() => chooseMood(index + 1)}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>

        {guiding && questions.length === 0 ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.accentText} />
            <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().journal.preparing}</Text>
          </View>
        ) : null}
        {guide && !guide.adapted && savedQuestions.length === 0 ? (
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().journal.notAdapted}</Text>
        ) : null}
        {shownAnswers.map((item, index) => (
          <View key={item.question} style={styles.block}>
            <Text style={[styles.question, { color: theme.colors.inkPrimary }]}>{item.question}</Text>
            {field(
              item.answer,
              (text) => setAnswers(shownAnswers.map((other, i) => (i === index ? { ...other, answer: text } : other))),
              L().journal.answerPlaceholder,
              item.question,
            )}
          </View>
        ))}

        {examenNote?.content.trim() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().journal.examenLabel}
            style={[
              styles.card,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
            ]}
            onPress={() => router.push({ pathname: '/notes/[id]', params: { id: examenNote.id } })}
          >
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().journal.examen}</Text>
            <Text style={[styles.hint, { color: theme.colors.inkPrimary }]} numberOfLines={6}>
              {examenNote.content.trim()}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.block}>
          <Text style={[styles.question, { color: theme.colors.inkPrimary }]}>{L().journal.free}</Text>
          {field(shownContent, setContent, L().journal.freePlaceholder, L().journal.freeLabel)}
        </View>

        {echoes.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline },
            ]}
          >
            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().journal.thatDay}</Text>
            {echoes.map((echo) => (
              <Pressable
                key={echo.day}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/journal/[date]', params: { date: echo.day } })}
              >
                <Text style={[styles.echoLabel, { color: theme.colors.accentText }]}>
                  {echo.label}
                  {echo.page?.mood ? ` · ${MOOD_EMOJIS[echo.page.mood - 1]}` : ''}
                </Text>
                <Text style={[styles.hint, { color: theme.colors.inkPrimary }]} numberOfLines={3}>
                  {echo.page!.content.trim() || echo.page!.answers?.find((item) => item.answer.trim())?.answer}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Pressable accessibilityRole="button" style={styles.link} onPress={() => router.push('/journal/profile')}>
          <Text style={{ color: theme.colors.accentText, fontWeight: '600' }}>{L().journal.profileLink}</Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 48 },
  theme: { fontSize: 13, fontWeight: '800', letterSpacing: 1.2 },
  hint: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  moods: { flexDirection: 'row', gap: 8 },
  mood: { flex: 1, minHeight: 52, borderWidth: 1.5, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 26 },
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  block: { gap: 6 },
  question: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  input: { minHeight: 96, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  echoLabel: { fontSize: 13, fontWeight: '700' },
  link: { minHeight: 44, justifyContent: 'center' },
});
