import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MOOD_EMOJIS, promptName } from '@nexus/types';
import * as notesApi from '../src/api/notes.api';
import { aiJson } from '../src/ai/ai-json';
import { myFirstName } from '../src/lib/user-name';
import { dayPlanItems } from '../src/components/examen/DayPlan';
import { PlanReview, planOutcome } from '../src/components/examen/PlanReview';
import { waitForFiling } from '../src/lib/filing';
import { livedDayKey } from '../src/lib/format';
import { listEnergyRatings, rateEnergy } from '../src/offline/energy-rating-repo';
import { getJournalEntry, saveJournalEntry } from '../src/offline/journal-repo';
import { hydrateLocal } from '../src/offline/local-sync';
import { createNote, getNote } from '../src/offline/notes-repo';
import { newId } from '../src/offline/id';
import { useRecordExamen } from '../src/hooks/useVoies';
import { KeyboardAwareScrollView } from '../src/components/ui/Keyboard';
import { TextField } from '../src/components/ui/TextField';
import { waitSortedHere } from '../src/ai/sort-here';
import { examenStreak, lightQuestion } from '../src/voies/examen-questions';
import { keepRecall, monthAgo, weekInFive } from '../src/voies/examen-day';
import { dayFacts, eveningLinks } from '../src/features/examen';
import { isOn } from '../src/features';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';
import { answerIn } from '../src/i18n/ai-language';
import { formatNumber } from '../src/i18n/format';

const steps = () => [L().cap.examen.stepEnergy, L().cap.examen.stepDay];
const ENERGY = [1, 2, 3, 4, 5];

// The coach's word at the end: short, warm, from the day's facts.
async function closingWord(input: {
  note: string;
  plannedDone: string | null;
  // The last examen's plan: missed lines, and the evenings in a row.
  planMissed: string | null;
  energy: number | null;
  mood: number | null;
}): Promise<string | null> {
  try {
    const who = promptName(await myFirstName());
    const { value } = await aiJson(
      `L'examen du soir de ${who} : ${input.note || '(pas de texte)'}
${[
  input.plannedDone ? `Journée : ${input.plannedDone}.` : '',
  input.planMissed ? `${input.planMissed}.` : '',
  isOn('energie') ? `Énergie ${input.energy ?? '?'}/5.` : '',
  isOn('journal') ? `Humeur ${input.mood ?? '?'}/5.` : '',
]
  .filter(Boolean)
  .join(' ')}
Écris un mot de fin en 2 phrases au plus : salue ce qui a été fait (surtout ce qui était en plus) ; si une partie du plan n'a pas été faite, relève-le sans reproche, et si cela dure depuis plusieurs soirs, propose une piste concrète et constructive (un plan plus léger, une seule priorité) ; et une phrase pour bien finir la soirée. Chaleureux, concret, sans flatterie ; aucune question ; tutoiement ; aucun accord masculin ou féminin qui se rapporte à ${who}.
${answerIn()}`,
      `Tu conclus l’examen du soir de ${who} dans son application NEXUS.`,
      { type: 'OBJECT', properties: { word: { type: 'STRING' } }, required: ['word'] },
    );
    const word = (value as { word?: unknown } | null)?.word;
    return typeof word === 'string' && word.trim() ? word.trim() : null;
  } catch {
    return null;
  }
}

// Mel, 2026-10-06 — the evening examen. Mel, 2026-11-14 — « je n'ai toujours
// pas envie d'y répondre » (1 + 2 + 4): 30 seconds of taps. Energy and mood;
// then the day as NEXUS saw it, the plan ticked line by line, one light
// question answered in a tap (optional), what's missing if anything (typed,
// or said) — and done. The plan is made in the morning (app/plan.tsx).
export default function ExamenScreen() {
  const params = useLocalSearchParams<{ note?: string; outcome?: string }>();
  // The day lived: after midnight, still the evening's (until 05:00).
  const today = livedDayKey();
  if (params.note) return <ExamenEnd noteId={params.note} outcome={params.outcome ?? 'uploaded'} today={today} />;
  return <ExamenDay today={today} />;
}

function ExamenDay({ today }: { today: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const recordExamen = useRecordExamen();
  // Mel, 2026-11-04: without Énergie nor Journal, nothing to rate first.
  const [step, setStep] = useState(isOn('energie') || isOn('journal') ? 0 : 1);

  const { data: ratings = [] } = useQuery({ queryKey: ['energy-ratings'], queryFn: listEnergyRatings });
  const { data: page } = useQuery({ queryKey: ['journal', 'entry', today], queryFn: () => getJournalEntry(today) });
  const { data: facts } = useQuery({ queryKey: ['examen', 'recap', today], queryFn: () => dayFacts(today) });
  const todayRating = ratings.find((rating) => rating.date === today);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const shownEnergy = energy ?? todayRating?.rating ?? null;
  const shownMood = mood ?? page?.mood ?? null;

  // The light question: the evening's, or the next one (« ↻ Une autre »).
  const [offset, setOffset] = useState(0);
  const question = lightQuestion(today, offset);
  const [choice, setChoice] = useState<string | null>(null);
  const [word, setWord] = useState('');
  const [missing, setMissing] = useState('');
  const [saving, setSaving] = useState(false);

  function chooseEnergy(value: number): void {
    setEnergy(value);
    void rateEnergy({ date: today, rating: value, forecast: todayRating?.forecast ?? null }).then(() =>
      queryClient.invalidateQueries({ queryKey: ['energy-ratings'] }),
    );
  }

  function chooseMood(value: number): void {
    setMood(value);
    void saveJournalEntry(today, { mood: value }).then(() => queryClient.invalidateQueries({ queryKey: ['journal'] }));
  }

  // The examen's note: the answer and what's missing, then the day as seen
  // (for the journal page, the week in five sentences, a month later).
  async function finish(): Promise<void> {
    if (saving) return;
    setSaving(true);
    const answer = [choice, word.trim()].filter(Boolean).join(' ');
    const lines = [
      ...(answer ? [L().cap.examen.answerLine(question.question, answer)] : []),
      ...(missing.trim() ? [L().cap.examen.missingLine(missing.trim())] : []),
    ];
    const seen = (facts ?? []).map((fact) => `• ${fact}`);
    const content =
      [...lines, ...(lines.length && seen.length ? [''] : []), ...seen].join('\n') || L().cap.examen.quietNote;
    const noteId = newId();
    try {
      await createNote(content, noteId, true);
      recordExamen.mutate(noteId);
      router.replace({ pathname: '/examen', params: { note: noteId, outcome: 'typed' } });
    } catch {
      setSaving(false);
    }
  }

  const button = (label: string, onPress: () => void, primary = true, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={[
        styles.button,
        primary ? { backgroundColor: theme.colors.accent } : { borderColor: theme.colors.accent, borderWidth: 1.5 },
        disabled && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Text style={[styles.buttonText, { color: primary ? theme.colors.accentForeground : theme.colors.accentText }]}>
        {label}
      </Text>
    </Pressable>
  );
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];
  const emojiChoices = question.choices.every((item) => [...item].length <= 2);

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.dots}>
        {steps().map((label, index) => (
          <View
            key={label}
            style={[styles.dot, { backgroundColor: index <= step ? theme.colors.accent : theme.colors.borderHairline }]}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={[styles.stepTitle, { color: theme.colors.inkPrimary }]}>
        {steps()[step]}
      </Text>

      {step === 0 ? (
        <>
          {isOn('energie') ? (
            <>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.examen.energyTitle}</Text>
              <View style={styles.choices}>
                {ENERGY.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: shownEnergy === value }}
                    accessibilityLabel={L().cap.examen.energyOf(value)}
                    style={[
                      styles.choice,
                      { borderColor: theme.colors.accent },
                      shownEnergy === value && { backgroundColor: theme.colors.accent },
                    ]}
                    onPress={() => chooseEnergy(value)}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        { color: shownEnergy === value ? theme.colors.accentForeground : theme.colors.inkPrimary },
                      ]}
                    >
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {todayRating?.forecast ? (
                <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
                  {L().cap.examen.forecast(
                    formatNumber(todayRating.forecast, Number.isInteger(todayRating.forecast) ? 0 : 1),
                  )}
                </Text>
              ) : null}
            </>
          ) : null}
          {isOn('journal') ? (
            <>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.examen.moodTitle}</Text>
              <View style={styles.choices}>
                {MOOD_EMOJIS.map((emoji, index) => (
                  <Pressable
                    key={emoji}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: shownMood === index + 1 }}
                    accessibilityLabel={L().cap.examen.moodOf(index + 1)}
                    style={[
                      styles.choice,
                      { borderColor: theme.colors.accent },
                      shownMood === index + 1 && { backgroundColor: theme.colors.surfaceOverlay },
                    ]}
                    onPress={() => chooseMood(index + 1)}
                  >
                    <Text style={styles.emoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {button(L().cap.examen.next, () => setStep(1))}
        </>
      ) : null}

      {step === 1 ? (
        <>
          {/* What NEXUS saw of the day: nothing to tell, only to glance at. */}
          <View style={card}>
            <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>
              {L().cap.examen.recapTitle}
            </Text>
            {facts === undefined ? (
              <ActivityIndicator color={theme.colors.accentText} />
            ) : facts.length === 0 ? (
              <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.examen.recapEmpty}</Text>
            ) : (
              facts.map((fact) => (
                <Text key={fact} style={[styles.hint, { color: theme.colors.inkPrimary }]}>
                  • {fact}
                </Text>
              ))
            )}
          </View>

          {/* The day's plan, ticked: done, not done, tomorrow. */}
          {isOn('memoire') ? <PlanReview today={today} /> : null}

          <View style={card}>
            <View style={styles.questionHead}>
              <Text style={[styles.label, styles.flush, styles.grow, { color: theme.colors.inkSecondary }]}>
                {L().cap.examen.lightTitle}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={L().cap.examen.another}
                hitSlop={8}
                onPress={() => {
                  setOffset((value) => value + 1);
                  setChoice(null);
                }}
              >
                <Text style={[styles.swapText, { color: theme.colors.accentText }]}>{L().cap.examen.another}</Text>
              </Pressable>
            </View>
            <Text style={[styles.question, { color: theme.colors.inkPrimary }]}>{question.question}</Text>
            <View style={emojiChoices ? styles.choices : styles.wrap}>
              {question.choices.map((item) => {
                const on = choice === item;
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={item}
                    style={[
                      emojiChoices ? styles.choice : styles.pill,
                      { borderColor: on ? theme.colors.accent : theme.colors.borderHairline },
                      on && { backgroundColor: emojiChoices ? theme.colors.surfaceOverlay : theme.colors.accent },
                    ]}
                    onPress={() => setChoice(on ? null : item)}
                  >
                    <Text
                      style={
                        emojiChoices
                          ? styles.emoji
                          : [
                              styles.pillText,
                              { color: on ? theme.colors.accentForeground : theme.colors.inkPrimary },
                            ]
                      }
                    >
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField
              accessibilityLabel={L().cap.examen.expressWord}
              value={word}
              onChangeText={setWord}
              placeholder={L().cap.examen.expressWord}
              placeholderTextColor={theme.colors.inkDisabled}
              maxLength={120}
              style={[styles.input, { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline }]}
            />
          </View>

          <View style={card}>
            <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>
              {L().cap.examen.missingTitle}
            </Text>
            <TextField
              accessibilityLabel={L().cap.examen.missingTitle}
              value={missing}
              onChangeText={setMissing}
              placeholder={L().cap.examen.missingPlaceholder}
              placeholderTextColor={theme.colors.inkDisabled}
              multiline
              maxLength={600}
              style={[
                styles.input,
                styles.multiline,
                { color: theme.colors.inkPrimary, borderColor: theme.colors.borderHairline },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              style={[styles.small, { borderColor: theme.colors.accent }]}
              onPress={() => router.replace('/dictate?mode=examen')}
            >
              <Text style={[styles.smallText, { color: theme.colors.accentText }]}>{L().cap.examen.missingDictate}</Text>
            </Pressable>
          </View>

          {button(L().cap.examen.finish, () => void finish(), true, saving)}
          {isOn('energie') || isOn('journal') ? button(L().cap.examen.back, () => setStep(0), false) : null}
        </>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

function ExamenEnd({ noteId, outcome, today }: { noteId: string; outcome: string; today: string }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const online = outcome === 'uploaded';
  // Mel, 2026-11-14: an evening of taps has nothing to sort — no waiting.
  const typed = outcome === 'typed';
  const [filed, setFiled] = useState<string[] | null>(null);
  const [waiting, setWaiting] = useState(!typed);
  // Mel, 2026-10-12 — away from the PC, Gemini sorts the note here: false
  // only when it couldn't (no network, no key) and the PC will.
  const [sortedHere, setSortedHere] = useState(true);
  const [word, setWord] = useState<string | null>(null);
  // What the evenings give (C).
  const [extras, setExtras] = useState<{
    week: string | null;
    month: { date: string; noteId: string; text: string } | null;
    links: string[];
  }>({ week: null, month: null, links: [] });
  const { data: streak = 0 } = useQuery({ queryKey: ['examen-streak', today], queryFn: () => examenStreak(today) });

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      if (!typed) {
        // A dictated note: the PC (or Gemini here) transcribes and sorts it.
        const summaries = online ? await waitForFiling(noteId, 120_000) : await waitSortedHere(noteId);
        if (cancelled) return;
        if (summaries) {
          setFiled(summaries);
          if (online) await hydrateLocal().catch(() => undefined);
          await queryClient.invalidateQueries({ queryKey: ['memoire'] });
        } else if (!online) {
          setSortedHere(false);
        }
        setWaiting(false);
      }
      const [note, plan, ratings, page, planned] = await Promise.all([
        online ? notesApi.get(noteId).catch(() => null) : getNote(noteId).catch(() => null),
        dayPlanItems(today),
        listEnergyRatings().catch(() => []),
        getJournalEntry(today).catch(() => null),
        planOutcome(today),
      ]);
      const content = note?.content ?? '';
      void Promise.all([weekInFive(today), monthAgo(today), eveningLinks(today), keepRecall(today, noteId, content)]).then(
        ([week, month, links]) => {
          if (!cancelled) setExtras({ week, month, links });
        },
      );
      const doneCount = plan.filter((item) => item.kind === 'task' && item.done).length;
      const plannedCount = plan.filter((item) => item.kind === 'task').length;
      const text = await closingWord({
        note: content,
        plannedDone: isOn('memoire') ? `${doneCount} tâche(s) faite(s) sur ${plannedCount} prévue(s)` : null,
        planMissed: planned.missed
          ? `${planned.missed} chose(s) du plan pas faite(s)${planned.streak >= 2 ? `, ${planned.streak} soirs de suite` : ''}`
          : null,
        energy: ratings.find((rating) => rating.date === today)?.rating ?? null,
        mood: page?.mood ?? null,
      });
      if (!cancelled) setWord(text);
    }
    void run();
    return () => {
      cancelled = true;
    };
    // Once, for this note.
  }, [noteId]);

  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.borderHairline }];

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
    >
      <Text accessibilityRole="header" style={[styles.stepTitle, { color: theme.colors.inkPrimary }]}>
        {L().cap.examen.done(streak)}
      </Text>
      {waiting ? (
        <View style={styles.waiting}>
          <ActivityIndicator color={theme.colors.accentText} />
          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.examen.planning}</Text>
        </View>
      ) : null}
      {!online && !typed && !waiting && !sortedHere ? (
        <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>{L().cap.examen.offline}</Text>
      ) : null}
      {word ? (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.surfaceOverlay, borderColor: theme.colors.borderHairline },
          ]}
        >
          <Text style={[styles.word, { color: theme.colors.inkPrimary }]}>{word}</Text>
        </View>
      ) : null}
      {/* Said rather than tapped: the day's plan is ticked here. */}
      {!typed && !waiting && isOn('memoire') ? <PlanReview today={today} /> : null}
      {extras.week ? (
        <View style={card}>
          <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>{L().cap.examen.week}</Text>
          <Text style={[styles.hint, { color: theme.colors.inkPrimary }]}>{extras.week}</Text>
        </View>
      ) : null}
      {extras.month ? (
        <Pressable
          accessibilityRole="button"
          style={card}
          onPress={() => router.push({ pathname: '/notes/[id]', params: { id: extras.month!.noteId } })}
        >
          <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>
            {L().cap.examen.monthAgo}
          </Text>
          <Text numberOfLines={4} style={[styles.hint, { color: theme.colors.inkPrimary }]}>
            {extras.month.text}
          </Text>
        </Pressable>
      ) : null}
      {extras.links.length > 0 ? (
        <View style={card}>
          <Text style={[styles.label, styles.flush, { color: theme.colors.inkSecondary }]}>{L().cap.examen.links}</Text>
          {extras.links.map((link) => (
            <Text key={link} style={[styles.hint, { color: theme.colors.inkPrimary }]}>
              {link}
            </Text>
          ))}
        </View>
      ) : null}
      {filed && filed.length > 0 ? (
        <View style={styles.filed}>
          <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>{L().cap.examen.filed}</Text>
          {filed.map((summary) => (
            <Text key={summary} style={[styles.hint, { color: theme.colors.inkPrimary }]}>
              • {summary}
            </Text>
          ))}
        </View>
      ) : null}
      {isOn('journal') ? (
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: theme.colors.accent }]}
          onPress={() => router.replace({ pathname: '/journal/[date]', params: { date: today } })}
        >
          <Text style={[styles.buttonText, { color: theme.colors.accentForeground }]}>{L().cap.examen.journal}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        style={[styles.button, { borderColor: theme.colors.accent, borderWidth: 1.5 }]}
        onPress={() => router.replace('/')}
      >
        <Text style={[styles.buttonText, { color: theme.colors.accentText }]}>{L().common.close}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 4 },
  dot: { width: 28, height: 4, borderRadius: 2 },
  stepTitle: { fontSize: 22, fontWeight: '800' },
  hint: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 6 },
  choices: { flexDirection: 'row', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flex: 1,
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { fontSize: 18, fontWeight: '700' },
  emoji: { fontSize: 26 },
  pill: { minHeight: 44, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, justifyContent: 'center' },
  pillText: { fontSize: 15, fontWeight: '600' },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  question: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  questionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  multiline: { minHeight: 64, paddingTop: 10, textAlignVertical: 'top' },
  swapText: { fontSize: 13, fontWeight: '600', paddingVertical: 4 },
  button: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.6 },
  waiting: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  word: { fontSize: 16, lineHeight: 23, fontStyle: 'italic' },
  filed: { gap: 4 },
  flush: { marginTop: 0 },
  small: {
    minHeight: 44,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  smallText: { fontSize: 15, fontWeight: '600' },
});
