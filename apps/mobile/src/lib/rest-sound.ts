import { useCallback } from 'react';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';

const REST_END = require('../../assets/sounds/rest-end.wav');
const BEEP_SHORT = require('../../assets/sounds/beep-short.wav');
const BEEP_LONG = require('../../assets/sounds/beep-long.wav');

// DL-UX-15: the end of a rest is a short sound that respects silent mode —
// no vibration, no notification. The audio mode is global to the app (Expo
// v56 docs) and VoiceRecorder sets its own when it records, so the mode is
// re-asserted right before each play: playsInSilentMode false (iOS mute
// switch / Android silent & vibrate stay silent). The beep mixes with Mel's
// music, on both: iOS rejects duckOthers when silent mode is respected
// (expo-audio AudioUtils.swift); Mel, 2026-11-30 — « lors d'un bip, cela
// coupe la musique du téléphone »: on Android, asking to duck took the audio
// focus, which some music apps answer by stopping. Mixing asks for nothing.
// Never throws — a missed beep must not break a session.
export function useRestSound(source: number = REST_END): () => void {
  const player = useAudioPlayer(source);
  return useCallback(() => {
    void (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: false,
          interruptionMode: 'mixWithOthers',
          allowsRecording: false,
        });
        await player.seekTo(0);
        player.play();
      } catch (err) {
        console.warn('Rest sound failed', err);
      }
    })();
  }, [player]);
}

// Mel, 2026-10-06 — a set's minuteur: a short beep for each of the last 3
// seconds, a long one at zero (same rules as the rest's sound).
export function useCountdownSounds(): { tick: () => void; end: () => void } {
  return { tick: useRestSound(BEEP_SHORT), end: useRestSound(BEEP_LONG) };
}
