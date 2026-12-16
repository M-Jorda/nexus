import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TextField } from '../src/components/ui/TextField';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Icon } from '../src/components/ui/Icon';
import { KeyboardSafeView } from '../src/components/ui/Keyboard';
import { saveVoiceRecording, transcribeHere } from '../src/lib/voice-note';
import { DictionaryPanel } from '../src/components/dictation/DictionaryPanel';
import { useLocalDictation } from '../src/lib/local-dictation';
import { getIsConnected } from '../src/offline/network-monitor';
import { newId } from '../src/offline/id';
import { addToShoppingList, createNote } from '../src/offline/notes-repo';
import { spokenItems } from '../src/lib/checklist';
import { useRecordExamen, useRecordLearning } from '../src/hooks/useVoies';
import { syncRemindersNow } from '../src/notifications/ReminderSync';
import { useTheme } from '../src/theme/useTheme';
import { tonightQuestions } from '../src/voies/examen-day';
import { waitForFiling } from '../src/lib/filing';
import { livedDayKey } from '../src/lib/format';
import { L } from '../src/i18n';

const KEEP_AWAKE_TAG = 'dictate';
const MIN_RECORDING_MS = 300;
const DONE_DELAY_MS = 1200;
const FILED_DELAY_MS = 3500;

// Epic 21 — the evening examen (La Voie, la Terre): dictated like any note,
// then counted for the day. Mel, 2026-10-06: tonight's questions come from
// voies/examen-questions.ts; once saved, the examen screen takes over (its
// end: tomorrow's plan).

type Phase = 'starting' | 'recording' | 'transcribing' | 'review' | 'saving' | 'filing' | 'done' | 'error';

function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// Recording mode is app-global: leave it as the rest of the app expects
// (the Epic 12 rest-timer beep must respect silent mode again).
async function resetAudioMode(): Promise<void> {
  await setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false, playsInSilentMode: false }).catch(
    () => undefined,
  );
  await deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
}

// Story 17.6 (FR-32): nexus://dictate — opened by the Quick Settings tile,
// the "Dicter une note" app shortcut and the home-screen widget. Records at
// once and stops only on Stop (Mel, 2026-09-25); keeps recording with the
// screen off (expo-audio background recording, a foreground service with its
// own notification). Registered outside the auth guard like widget-capture:
// the offline queue needs no token.
export default function DictateScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; habitId?: string; name?: string; q?: string }>();
  const examen = params.mode === 'examen';
  // Mel, 2026-11-03 — the coach's question back at the examen's end: answered
  // like the examen (recorded, transcribed, read again), kept with it.
  const relance = params.mode === 'relance' && !!params.q;
  const evening = examen || relance;
  // Epic 24 (Vent): the Sunday question.
  const vent = params.mode === 'vent';
  // Epic 22 (Eau): "what did I learn" for one socle (chess, crochet…).
  const learnFor = params.mode === 'learn' && params.habitId ? params.habitId : null;
  // Mel, 2026-10-21 — « ajoute X à ma liste de courses »: heard on the phone
  // (no PC to wait for), its items added to the list at once.
  const courses = params.mode === 'courses';
  // Mel, 2026-10-12: what the app asks for feeds it, « Pour NEXUS » — never
  // among the notes to sort.
  const forApp = evening || vent || learnFor !== null;
  const queryClient = useQueryClient();
  const recordExamen = useRecordExamen();
  const tonight = examen
    ? tonightQuestions(livedDayKey())
    : relance
      ? [{ reserve: L().dictee.coach, question: params.q! }]
      : [];
  const recordLearning = useRecordLearning();
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    directory: 'document',
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(recorder, 200);
  // Away from the PC: the phone's own recognition (live text + WAV).
  const local = useLocalDictation(() => void stopAndSave());
  const localMode = useRef(false);
  const [phase, setPhase] = useState<Phase>('starting');
  const [message, setMessage] = useState('');
  const [filed, setFiled] = useState<string[]>([]);
  const closedRef = useRef(false);
  const phaseRef = useRef<Phase>('starting');
  phaseRef.current = phase;
  // Mel, 2026-10-11 — « je vois le texte s'écrire… mais je ne peux éditer »:
  // the phone's text, read and corrected after Stop, before it is saved.
  const pending = useRef<{ uri: string; heard: string } | null>(null);
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollView>(null);

  function close(): void {
    if (closedRef.current) return;
    closedRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      // Opened cold from the tile or a shortcut: go back to whatever Mel
      // was doing instead of leaving NEXUS open in his pocket.
      BackHandler.exitApp();
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function start(): Promise<void> {
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          throw new Error('permission');
        }
        await activateKeepAwakeAsync(KEEP_AWAKE_TAG);
        // Mel, 2026-11-03 — « le soir, je ne veux pas voir le speech to text en
        // temps réel »: the examen is always recorded, transcribed after Stop.
        if (!evening && (courses || !getIsConnected()) && (await local.start().catch(() => false))) {
          if (cancelled) return local.abort();
          localMode.current = true;
          setPhase('recording');
          return;
        }
        if (courses) throw new Error('recognition');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, allowsBackgroundRecording: true });
        await recorder.prepareToRecordAsync();
        if (cancelled) return;
        recorder.record();
        setPhase('recording');
      } catch (err) {
        if (cancelled) return;
        setMessage(
          err instanceof Error && err.message === 'permission'
            ? L().dictee.micDenied
            : err instanceof Error && err.message === 'recognition'
              ? L().dictee.recognitionFailed
              : L().dictee.startFailed,
        );
        setPhase('error');
        void resetAudioMode();
      }
    }
    void start();
    return () => {
      cancelled = true;
      // Left without Stop (screen closed by the system): drop the recording.
      if (phaseRef.current === 'review' && pending.current) {
        void FileSystem.deleteAsync(pending.current.uri, { idempotent: true }).catch(() => undefined);
      } else if (phaseRef.current === 'recording' && localMode.current) {
        local.abort();
      } else if (phaseRef.current === 'recording') {
        void recorder
          .stop()
          .then(() => (recorder.uri ? FileSystem.deleteAsync(recorder.uri, { idempotent: true }) : undefined))
          .catch(() => undefined);
      }
      void resetAudioMode();
    };
    // Deliberate dependencies: once per opening.
  }, []);

  // The phone's recognition: its WAV is moved out of the cache (the sync
  // reads it later), its text kept with the note.
  async function stopLocal(): Promise<{ uri: string | null; duration: number; text: string }> {
    const result = await local.stop();
    void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    if (!result.uri) return { uri: null, duration: result.durationMs, text: result.text };
    const kept = `${FileSystem.documentDirectory}dictation-${newId()}.wav`;
    await FileSystem.moveAsync({ from: result.uri, to: kept });
    return { uri: kept, duration: result.durationMs, text: result.text };
  }

  async function stopAndSave(): Promise<void> {
    if (phaseRef.current !== 'recording') return;
    phaseRef.current = 'saving';
    setPhase('saving');
    let uri: string | null;
    let duration: number;
    let heard = '';
    try {
      if (localMode.current) {
        ({ uri, duration, text: heard } = await stopLocal());
      } else {
        duration = state.durationMillis;
        await recorder.stop();
        uri = recorder.uri;
      }
    } catch {
      setMessage(L().dictee.recordFailed);
      setPhase('error');
      return;
    } finally {
      if (!localMode.current) void resetAudioMode();
    }
    if (!uri || duration < MIN_RECORDING_MS) {
      if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      setMessage(L().dictee.tooShort);
      setPhase('error');
      return;
    }
    if (courses && !heard.trim()) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
      setMessage(L().dictee.heardNothing);
      setPhase('error');
      return;
    }
    if (evening && !localMode.current) {
      await transcribeForReview(uri);
      return;
    }
    if (heard.trim()) {
      pending.current = { uri, heard: heard.trim() };
      setDraft(heard.trim());
      setPhase('review');
      return;
    }
    await save(uri, heard);
  }

  // Mel, 2026-11-03 — the evening's audio, transcribed once it's over (Gemini,
  // Mel's dictionary), then read and corrected before it's saved. Without
  // internet it goes the usual way (the PC transcribes it later).
  async function transcribeForReview(uri: string): Promise<void> {
    phaseRef.current = 'transcribing';
    setPhase('transcribing');
    const text = (await transcribeHere(uri))?.trim() ?? '';
    if (!text) {
      await save(uri, '');
      return;
    }
    pending.current = { uri, heard: text };
    setDraft(text);
    phaseRef.current = 'review';
    setPhase('review');
  }

  // After the review: corrected, the text is the note (a typed note, filed
  // by the PC's AI like any other — no transcription to overwrite it);
  // untouched, the recording goes the usual way.
  async function confirmReview(): Promise<void> {
    const kept = pending.current;
    if (phaseRef.current !== 'review' || !kept) return;
    pending.current = null;
    phaseRef.current = 'saving';
    setPhase('saving');
    const text = draft.trim();
    if (!text) {
      await FileSystem.deleteAsync(kept.uri, { idempotent: true }).catch(() => undefined);
      close();
      return;
    }
    if (courses) {
      await FileSystem.deleteAsync(kept.uri, { idempotent: true }).catch(() => undefined);
      const items = spokenItems(text);
      try {
        const { added } = await addToShoppingList(items);
        void queryClient.invalidateQueries({ queryKey: ['notes'] });
        setMessage(added > 0 ? L().dictee.groceriesAdded(added, items.join(', ')) : L().dictee.groceriesAlready);
        setPhase('done');
        setTimeout(close, DONE_DELAY_MS);
      } catch {
        setMessage(L().dictee.groceriesFailed);
        setPhase('error');
      }
      return;
    }
    // The examen's text is Gemini's already: saved as written, not sent again.
    if (text === kept.heard && !evening) {
      await save(kept.uri, kept.heard);
      return;
    }
    const noteId = newId();
    try {
      await createNote(relance ? `${L().dictee.coachFollowUp(params.q!)}\n\n${text}` : text, noteId, forApp);
    } catch {
      setMessage(L().dictee.noteFailed);
      setPhase('error');
      return;
    }
    await FileSystem.deleteAsync(kept.uri, { idempotent: true }).catch(() => undefined);
    await after('typed', noteId, text);
  }

  async function save(uri: string, heard: string): Promise<void> {
    const { outcome, noteId, text } = await saveVoiceRecording(uri, heard, forApp);
    await after(outcome, noteId, text ?? (heard || undefined));
  }

  async function after(
    outcome: 'uploaded' | 'transcribed' | 'queued' | 'typed',
    noteId: string,
    text?: string,
  ): Promise<void> {
    void queryClient.invalidateQueries({ queryKey: ['notes', 'list'] });
    // Queued like the note itself when the PC is away (sent on return).
    if (learnFor) recordLearning.mutate({ habitId: learnFor, noteId });
    if (relance) {
      setMessage(L().dictee.answerKept);
      setPhase('done');
      setTimeout(close, DONE_DELAY_MS);
      return;
    }
    if (examen) {
      recordExamen.mutate(noteId);
      // Mel, 2026-10-06 — the examen screen ends it: tomorrow's plan.
      closedRef.current = true;
      router.replace({ pathname: '/examen', params: { note: noteId, outcome } });
      return;
    }
    if (outcome === 'typed') {
      setMessage(L().dictee.noteSaved);
      setPhase('done');
      setTimeout(close, DONE_DELAY_MS);
      return;
    }
    // Mel, 2026-10-06: the PC away, Gemini wrote it from the phone — and,
    // since 2026-10-12, sorts it here too (src/ai/sort-here.ts).
    if (outcome === 'transcribed') {
      setMessage(L().dictee.transcribed(text ?? ''));
      setPhase('done');
      setTimeout(close, DONE_DELAY_MS);
      return;
    }
    if (outcome === 'queued') {
      setMessage(text ? L().dictee.queued(text) : L().dictee.queuedAudio);
      setPhase('done');
      setTimeout(close, DONE_DELAY_MS);
      return;
    }
    setPhase('filing');
    const summaries = await waitForFiling(noteId);
    if (summaries === null) {
      setMessage(L().dictee.savedSoon);
    } else {
      await syncRemindersNow(queryClient).catch(() => undefined);
      setFiled(summaries);
      setMessage(summaries.length > 0 ? L().dictee.filed : L().dictee.nothingToFile);
    }
    void queryClient.invalidateQueries({ queryKey: ['memoire'] });
    setPhase('done');
    setTimeout(close, summaries && summaries.length > 0 ? FILED_DELAY_MS : DONE_DELAY_MS);
  }

  async function discard(): Promise<void> {
    if (phaseRef.current === 'review' && pending.current) {
      phaseRef.current = 'saving';
      await FileSystem.deleteAsync(pending.current.uri, { idempotent: true }).catch(() => undefined);
      pending.current = null;
    } else if (phaseRef.current === 'recording' && localMode.current) {
      phaseRef.current = 'saving';
      local.abort();
    } else if (phaseRef.current === 'recording') {
      setPhase('saving');
      await recorder.stop().catch(() => undefined);
      if (recorder.uri) await FileSystem.deleteAsync(recorder.uri, { idempotent: true }).catch(() => undefined);
      void resetAudioMode();
    }
    close();
  }

  // Android back while recording: Stop is the only way to end silently, so
  // back asks (Mel's choice: nothing stops a dictation by accident).
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phaseRef.current !== 'recording' && phaseRef.current !== 'review') return false;
      const review = phaseRef.current === 'review';
      Alert.alert(review ? L().dictee.saveNote : L().dictee.finish, undefined, [
        { text: L().dictee.continue, style: 'cancel' },
        { text: L().dictee.discard, style: 'destructive', onPress: () => void discard() },
        { text: L().common.save, onPress: () => void (review ? confirmReview() : stopAndSave()) },
      ]);
      return true;
    });
    return () => subscription.remove();
    // Deliberate dependencies: handlers read refs.
  }, []);

  const level = localMode.current
    ? local.level
    : Number.isFinite(state.metering)
      ? Math.max(0, Math.min(1, ((state.metering ?? -60) + 60) / 60))
      : 0;
  const elapsed = localMode.current ? local.elapsed : state.durationMillis;
  const recording = phase === 'recording';

  if (phase === 'review') {
    return (
      <KeyboardSafeView style={{ backgroundColor: theme.colors.surfaceBase }}>
        <View style={[styles.review, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
            {L().dictee.review}
          </Text>
          <Text style={[styles.message, { color: theme.colors.inkSecondary }]}>
            {courses ? L().dictee.reviewGroceries : evening ? L().dictee.reviewGemini : L().dictee.reviewPhone}
          </Text>
          <TextField
            accessibilityLabel={L().dictee.textLabel}
            value={draft}
            onChangeText={setDraft}
            multiline
            textAlignVertical="top"
            style={[
              styles.draft,
              {
                color: theme.colors.inkPrimary,
                backgroundColor: theme.colors.surfaceRaised,
                borderColor: theme.colors.borderHairline,
              },
            ]}
          />
          {evening ? <DictionaryPanel before={pending.current?.heard ?? ''} after={draft} /> : null}
          <Pressable
            accessibilityRole="button"
            style={[styles.saveButton, { backgroundColor: theme.colors.accent }]}
            onPress={() => void confirmReview()}
          >
            <Text style={[styles.saveText, { color: theme.colors.accentForeground }]}>{L().common.save}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => void discard()}>
            <Text style={[styles.cancelText, { color: theme.colors.inkSecondary }]}>{L().dictee.discard}</Text>
          </Pressable>
        </View>
      </KeyboardSafeView>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.surfaceBase, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 },
      ]}
    >
      {/* Mel, 2026-10-11: the live text grew and pushed Stop off the screen —
          this part scrolls (to its end as the text comes), Stop stays put. */}
      <ScrollView
        ref={scroll}
        style={styles.topScroll}
        contentContainerStyle={styles.top}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {phase === 'starting'
            ? L().dictee.preparing
            : recording
              ? examen
                ? L().dictee.examen
                : relance
                  ? L().dictee.coachAsks
                  : learnFor
                    ? L().dictee.learned
                    : vent
                      ? L().dictee.sunday
                      : courses
                        ? L().dictee.groceries
                        : L().dictee.listening
              : phase === 'transcribing'
                ? L().dictee.transcribing
                : phase === 'saving'
                  ? L().common.saving
                  : phase === 'filing'
                    ? L().dictee.filing
                    : phase === 'done'
                      ? L().dictee.done
                      : L().dictee.oops}
        </Text>
        {recording && evening ? (
          <View style={styles.questions}>
            {tonight.map((item) => (
              <Text key={item.question} style={[styles.question, { color: theme.colors.inkPrimary }]}>
                {item.reserve ? (
                  <Text style={[styles.tonight, { color: theme.colors.inkSecondary }]}>
                    {item.reserve.toUpperCase()} ·{' '}
                  </Text>
                ) : null}
                {item.question}
              </Text>
            ))}
          </View>
        ) : null}
        {recording && vent ? (
          <View style={styles.questions}>
            <Text style={[styles.question, { color: theme.colors.inkPrimary }]}>{L().dictee.otherSchool}</Text>
            <Text style={[styles.message, { color: theme.colors.inkSecondary }]}>{L().dictee.source}</Text>
          </View>
        ) : null}
        {recording && learnFor && params.name ? (
          <Text style={[styles.question, { color: theme.colors.inkSecondary }]}>{params.name}</Text>
        ) : null}
        {recording ? (
          <>
            <Text
              accessibilityLabel={L().dictee.duration(clock(elapsed))}
              style={[styles.clock, { color: theme.colors.inkSecondary }]}
            >
              {clock(elapsed)}
            </Text>
            <View style={[styles.meter, { backgroundColor: theme.colors.surfaceOverlay }]}>
              <View
                style={[
                  styles.meterFill,
                  { width: `${Math.round(8 + level * 92)}%`, backgroundColor: theme.colors.accent },
                ]}
              />
            </View>
          </>
        ) : null}
        {recording && localMode.current ? (
          <>
            <Text style={[styles.message, { color: theme.colors.inkSecondary }]}>{L().dictee.offline}</Text>
            <Text accessibilityLiveRegion="polite" style={[styles.live, { color: theme.colors.inkPrimary }]}>
              {local.text || '…'}
            </Text>
          </>
        ) : null}
        {message ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.message, { color: phase === 'error' ? theme.colors.danger : theme.colors.inkSecondary }]}
          >
            {message}
          </Text>
        ) : null}
        {filed.map((summary) => (
          <Text key={summary} style={[styles.filed, { color: theme.colors.inkPrimary }]}>
            {summary}
          </Text>
        ))}
      </ScrollView>

      {recording ? (
        <View style={styles.bottom}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={L().dictee.stopLabel}
            style={[styles.stop, { backgroundColor: theme.colors.accent }]}
            onPress={() => void stopAndSave()}
          >
            <Icon name="stop" size={40} color={theme.colors.accentForeground} />
          </Pressable>
          <Text style={[styles.stopLabel, { color: theme.colors.inkSecondary }]}>{L().dictee.stop}</Text>
          <Pressable accessibilityRole="button" style={styles.cancel} onPress={() => void discard()}>
            <Text style={[styles.cancelText, { color: theme.colors.inkSecondary }]}>{L().dictee.discard}</Text>
          </Pressable>
        </View>
      ) : phase === 'error' || phase === 'filing' || phase === 'done' ? (
        <Pressable accessibilityRole="button" style={styles.cancel} onPress={close}>
          <Text style={[styles.cancelText, { color: theme.colors.accentText }]}>{L().common.close}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  topScroll: { flex: 1, alignSelf: 'stretch', marginBottom: 16 },
  top: {
    alignItems: 'center',
    gap: 16,
    paddingBottom: 8,
  },
  review: { flex: 1, paddingHorizontal: 20, gap: 12 },
  draft: { flex: 1, borderWidth: 1, borderRadius: 14, padding: 12, fontSize: 17, lineHeight: 24 },
  saveButton: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '700' },
  title: {
    fontSize: 28,
    fontWeight: '700',
  },
  clock: {
    fontSize: 20,
    fontVariant: ['tabular-nums'],
  },
  meter: {
    alignSelf: 'stretch',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  meterFill: {
    height: 8,
    borderRadius: 4,
  },
  tonight: { fontSize: 11, fontWeight: '700', letterSpacing: 1.32, marginTop: 10 },
  guided: { fontSize: 16, fontWeight: '600', textAlign: 'center', lineHeight: 22, paddingHorizontal: 12 },
  questions: {
    gap: 6,
    alignItems: 'center',
  },
  question: {
    fontSize: 18,
    fontWeight: '600',
  },
  live: {
    fontSize: 18,
    textAlign: 'center',
    lineHeight: 26,
  },
  filed: {
    fontSize: 16,
    textAlign: 'center',
  },
  message: {
    fontSize: 15,
    textAlign: 'center',
  },
  bottom: {
    alignItems: 'center',
    gap: 8,
  },
  stop: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopLabel: {
    fontSize: 15,
  },
  cancel: {
    minHeight: 48,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '500',
  },
});
