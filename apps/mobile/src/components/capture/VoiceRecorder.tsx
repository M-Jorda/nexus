import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
// SDK 54+: the classic functions live in /legacy — imported from the root
// they throw at runtime (which silently stranded voice notes).
import * as FileSystem from 'expo-file-system/legacy';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useTheme } from '../../theme/useTheme';
import { Icon } from '../ui/Icon';
import { L } from '../../i18n';

const BAR_COUNT = 5;
// Below this, `stop()` almost certainly caught an empty/near-empty file
// (e.g. an accidental tap-and-release) — treating it as a real recording
// would send an unusable clip through transcription for nothing.
const MIN_RECORDING_MS = 300;

// `metering` is dBFS, roughly -60 (near silence) to 0 (clipping) in
// practice — there's no fixed floor in the API, so clamp defensively.
// Also guards non-finite values (NaN/-Infinity), which some platforms can
// report transiently right as recording starts.
function normalizeMetering(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) {
    return 0.15;
  }
  const clamped = Math.max(-60, Math.min(0, db));
  return 0.15 + 0.85 * ((clamped + 60) / 60);
}

function Waveform({ metering }: { metering: number | undefined }) {
  const theme = useTheme();
  const level = normalizeMetering(metering);
  return (
    <View style={styles.waveform} accessible={false}>
      {Array.from({ length: BAR_COUNT }, (_, i) => {
        // Staggered per-bar scale around the current level so the bars read
        // as a wave rather than five identical blocks moving in lockstep.
        const stagger = 1 - Math.abs(i - (BAR_COUNT - 1) / 2) * 0.12;
        const height = Math.max(4, Math.round(20 * level * stagger));
        return <View key={i} style={[styles.waveformBar, { height, backgroundColor: theme.colors.danger }]} />;
      })}
    </View>
  );
}

// Story 3.3: mic button in the CaptureSheet toolbar (Note mode only, AC1).
// Recording -> stop is a single tap-target that toggles between the idle
// mic icon and the animated waveform + "Enregistrement…" label; the parent
// (CaptureSheet) decides what happens to the resulting file (online
// transcribe upload vs. offline WatermelonDB queue) via `onRecorded`.
//
// `isOpen` mirrors the parent sheet's own open/visible state — RN's `Modal`
// doesn't unmount its children just because `visible` flips to false, so
// without this a recording started here keeps running (mic held open,
// battery drain, a file nothing will ever reference) if the sheet is
// dismissed mid-recording.
export function VoiceRecorder({
  isOpen,
  disabled,
  autoStart,
  onRecorded,
  onError,
}: {
  isOpen: boolean;
  disabled?: boolean;
  // Story 15.7: Esprit's compose mic opens the sheet recording right away
  // (same permission flow as tapping this button).
  autoStart?: boolean;
  onRecorded: (uri: string) => void;
  onError: (message: string) => void;
}) {
  const theme = useTheme();
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    // Recording to the document directory (not the default 'cache') is
    // what makes AC5's "still exists after a force-close relaunch"
    // guarantee hold without a separate copy step.
    directory: 'document',
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(recorder, 100);
  // `state.isRecording` only updates on the 100ms poll — a second tap in
  // that window would call prepareToRecordAsync()/record() concurrently.
  // This ref is set synchronously, closing the gap the poll can't.
  const isStartingRef = useRef(false);
  // Story 15.7 review: on Android the sheet's Modal unmounts this component
  // when it closes, so the isOpen effect below never sees the transition —
  // a recording left running (backdrop tap during a dictation) must be
  // stopped and its file deleted on unmount; a start still awaiting must
  // not record nor alert once unmounted.
  const mountedRef = useRef(true);
  const recordingRef = useRef(false);
  recordingRef.current = state.isRecording;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recordingRef.current) {
        void recorder
          .stop()
          .then(() => {
            if (recorder.uri) void FileSystem.deleteAsync(recorder.uri, { idempotent: true });
          })
          .catch(() => undefined);
      }
    };
    // Deliberate dependencies: unmount only.
  }, []);

  useEffect(() => {
    if (!isOpen && state.isRecording) {
      void recorder.stop().then(() => {
        if (recorder.uri) {
          void FileSystem.deleteAsync(recorder.uri, { idempotent: true });
        }
      });
    }
    // Keyed on isOpen only: the job is the open -> closed transition
    // (discard a recording left running). `state` changes on every 100 ms
    // poll and `recorder` is stable, so neither needs to re-trigger this.
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && autoStart) {
      void startRecording();
    }
    // Deliberate dependencies: once per opening.
  }, [isOpen, autoStart]);

  async function startRecording(): Promise<void> {
    if (disabled || state.isRecording || isStartingRef.current) {
      return;
    }
    isStartingRef.current = true;
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!mountedRef.current) return;
      if (!permission.granted) {
        onError(L().notes.recorder.noMic);
        return;
      }
      // The audio mode is global to the app: set the recording mode only when
      // a recording actually starts — setting it on mount (the capture sheet
      // is always mounted) forced every other sound, like the Epic 12 rest
      // timer beep (lib/rest-sound.ts), to play through silent mode.
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!mountedRef.current) return;
      recorder.record();
    } catch {
      if (!mountedRef.current) return;
      onError(L().notes.recorder.error);
    } finally {
      isStartingRef.current = false;
    }
  }

  async function stopRecording(): Promise<void> {
    const durationMillis = state.durationMillis;
    try {
      await recorder.stop();
    } catch {
      onError(L().notes.recorder.error);
      return;
    }
    if (!recorder.uri) {
      onError(L().notes.recorder.error);
      return;
    }
    if (durationMillis < MIN_RECORDING_MS) {
      await FileSystem.deleteAsync(recorder.uri, { idempotent: true });
      onError(L().notes.recorder.tooShort);
      return;
    }
    onRecorded(recorder.uri);
  }

  if (state.isRecording) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={L().notes.recorder.stop}
        style={styles.recordingRow}
        onPress={stopRecording}
      >
        <Waveform metering={state.metering} />
        <Text style={[styles.recordingLabel, { color: theme.colors.danger }]}>{L().notes.recorder.recording}</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={L().notes.recorder.record}
      disabled={disabled}
      style={[styles.micButton, disabled && styles.micButtonDisabled]}
      onPress={startRecording}
    >
      <Icon name="mic" size={24} color={theme.colors.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  micButton: {
    height: 36,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micButtonDisabled: {
    opacity: 0.4,
  },
  recordingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 20,
  },
  waveformBar: {
    width: 3,
    borderRadius: 2,
  },
  recordingLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
});
