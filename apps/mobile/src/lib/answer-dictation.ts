import { useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import type { LessonLang } from '@nexus/types';
import { isDeviceOnline } from '../offline/network-monitor';
import { frenchModelInstalled } from './local-dictation';

// Mel, 2026-10-05 — an answer of the lesson test, spoken: the phone's own
// speech recognition (on the device for French once its model is installed,
// else Google's online one), in the test's language, the text live in the
// answer field — editable before it is sent. No audio is kept.

const LANG: Record<LessonLang, string> = { fr: 'fr-FR', en: 'en-US' };
const ON_DEVICE_SERVICE = 'com.google.android.as';

export function useAnswerDictation(lang: LessonLang, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const finals = useRef<string[]>([]);
  const base = useRef('');
  const emit = useRef(onText);
  emit.current = onText;

  const join = (interim: string) => [base.current, ...finals.current, interim].join(' ').replace(/\s+/g, ' ').trim();

  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal) {
      finals.current = [...finals.current, transcript];
      emit.current(join(''));
    } else {
      emit.current(join(transcript));
    }
  });
  useSpeechRecognitionEvent('end', () => setListening(false));

  // False when no recognition can run (no permission, or offline without
  // the on-device model). `current`: what is already in the field.
  async function start(current: string): Promise<boolean> {
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted || !ExpoSpeechRecognitionModule.supportsRecording()) return false;
    const onDevice = lang === 'fr' && (await frenchModelInstalled());
    if (!onDevice && !isDeviceOnline()) return false;
    base.current = current;
    finals.current = [];
    setListening(true);
    ExpoSpeechRecognitionModule.start({
      lang: LANG[lang],
      interimResults: true,
      continuous: true,
      addsPunctuation: true,
      requiresOnDeviceRecognition: onDevice,
      ...(onDevice && { androidRecognitionServicePackage: ON_DEVICE_SERVICE }),
    });
    return true;
  }

  function stop(): void {
    ExpoSpeechRecognitionModule.stop();
  }

  return { start, stop, listening };
}
