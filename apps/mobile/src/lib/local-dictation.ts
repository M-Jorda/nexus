import { useEffect, useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { isDeviceOnline } from '../offline/network-monitor';
import { localeTag } from '../i18n';

// Mel, 2026-09-26 — dictating away from the PC: the phone's own speech
// recognition shows the text live and keeps the audio (a 16 kHz WAV). The
// note is saved with that text at once; the audio still goes to the PC on
// return and Gemini's transcript replaces it. On-device when the French
// model is installed (Réglages → Dictée), else Google's online recognition;
// without either the caller records as usual.

const ON_DEVICE_SERVICE = 'com.google.android.as';
const END_TIMEOUT_MS = 5_000;

export async function frenchModelInstalled(): Promise<boolean> {
  try {
    const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({
      androidRecognitionServicePackage: ON_DEVICE_SERVICE,
    });
    return installedLocales.some((locale) => locale.toLowerCase().startsWith('fr'));
  } catch {
    return false;
  }
}

export async function downloadFrenchModel(): Promise<string> {
  const { status } = await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale: localeTag() });
  return status;
}

export function useLocalDictation(onUnexpectedEnd: () => void) {
  const [finals, setFinals] = useState<string[]>([]);
  const [interim, setInterim] = useState('');
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const active = useRef(false);
  const stopping = useRef(false);
  const audioUri = useRef<string | null>(null);
  const textRef = useRef('');
  const ended = useRef<(() => void) | null>(null);
  const startedAt = useRef(0);
  const onEnd = useRef(onUnexpectedEnd);
  onEnd.current = onUnexpectedEnd;

  const text = [...finals, interim].join(' ').replace(/\s+/g, ' ').trim();
  textRef.current = text;

  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal) {
      setFinals((prev) => [...prev, transcript]);
      setInterim('');
    } else {
      setInterim(transcript);
    }
  });
  useSpeechRecognitionEvent('volumechange', (event) => setLevel(Math.max(0, Math.min(1, event.value / 10))));
  useSpeechRecognitionEvent('audioend', (event) => {
    if (event.uri) audioUri.current = event.uri;
  });
  useSpeechRecognitionEvent('end', () => {
    const wasActive = active.current;
    active.current = false;
    ended.current?.();
    // Stopped by the system (not by Mel): save what was heard.
    if (wasActive && !stopping.current) onEnd.current();
  });

  useEffect(() => {
    if (!active.current) return undefined;
    const timer = setInterval(() => setElapsed(Date.now() - startedAt.current), 500);
    return () => clearInterval(timer);
  });

  // False when neither on-device nor online recognition can run.
  async function start(): Promise<boolean> {
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted || !ExpoSpeechRecognitionModule.supportsRecording()) return false;
    const onDevice = await frenchModelInstalled();
    if (!onDevice && !isDeviceOnline()) return false;
    setFinals([]);
    setInterim('');
    audioUri.current = null;
    stopping.current = false;
    active.current = true;
    startedAt.current = Date.now();
    setElapsed(0);
    ExpoSpeechRecognitionModule.start({
      lang: localeTag(),
      interimResults: true,
      continuous: true,
      addsPunctuation: true,
      requiresOnDeviceRecognition: onDevice,
      ...(onDevice && { androidRecognitionServicePackage: ON_DEVICE_SERVICE }),
      recordingOptions: { persist: true, outputSampleRate: 16000 },
    });
    return true;
  }

  // Stops and resolves once the recognizer has ended (text + audio file).
  async function stop(): Promise<{ uri: string | null; text: string; durationMs: number }> {
    stopping.current = true;
    const durationMs = Date.now() - startedAt.current;
    if (active.current) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, END_TIMEOUT_MS);
        ended.current = () => {
          clearTimeout(timer);
          resolve();
        };
        ExpoSpeechRecognitionModule.stop();
      });
    }
    ended.current = null;
    return { uri: audioUri.current, text: textRef.current, durationMs };
  }

  function abort(): void {
    stopping.current = true;
    if (active.current) ExpoSpeechRecognitionModule.abort();
  }

  return { start, stop, abort, text, level, elapsed };
}
