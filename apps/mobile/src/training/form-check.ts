import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
// SDK 54+: the classic functions live in /legacy.
import * as FileSystem from 'expo-file-system/legacy';
import { personalize, type Exercise, type ExerciseCoachNote, type WorkoutSet } from '@nexus/types';
import { geminiJsonWithVideo } from '../ai/gemini-direct';
import { formatWorkoutSet } from '../lib/training-format';
import { myFirstName } from '../lib/user-name';
import { L } from '../i18n';
import { aiUnits, answerIn } from '../i18n/ai-language';

// Mel, 2026-10-24 — « mettre de temps en temps une vidéo de moi en train de
// faire une série : l'IA l'analyse et dit ce qui ne va pas, ce qui pourrait
// être amélioré et ce qui est parfait ». Gemini watches the video itself
// (Claude through the PC reads no video), from the phone with Mel's key. The
// video is deleted at Google right after and, when the camera took it, on the
// phone too; only a short summary is kept, when Mel asks, as a note the coach
// reads (« Expliquer au coach »).
// Mel, 2026-10-24: the whole set is filmed (no one starts filming at the last
// reps), then Mel picks a passage of 30 s at most, the last reps by default,
// where form gives way. The whole file is sent; Gemini only watches the
// passage (start/end offsets), so only it is counted.

const MAX_RECORD_SEC = 120;
const MAX_PICKED_SEC = 180;
export const CLIP_SEC = 30;
// Enough frames to follow each rep (Gemini looks at one a second by default).
const FPS = 3;

export interface PickedVideo {
  uri: string;
  mimeType: string;
  // Taken by the camera now: a copy of ours, deleted after the analysis.
  fromCamera: boolean;
  // From the picker; null when it didn't say (the player reads it then).
  durationSec: number | null;
}

// The passage Gemini watches, in seconds from the video's start.
export interface Clip {
  startSec: number;
  endSec: number;
}

// The last CLIP_SEC seconds, or the whole video when it's shorter.
export function lastClip(durationSec: number): Clip {
  return { startSec: Math.max(0, durationSec - CLIP_SEC), endSec: durationSec };
}

const durationOf = (asset: ImagePicker.ImagePickerAsset) => (asset.duration ? asset.duration / 1000 : null);

export function pickSetVideo(source: 'camera' | 'gallery'): Promise<PickedVideo | null> {
  return source === 'camera' ? fromCamera() : fromGallery();
}

async function fromCamera(): Promise<PickedVideo | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(L().sport.formCheck.camera, L().sport.formCheck.cameraDenied);
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: MAX_RECORD_SEC });
  const asset = result.canceled ? null : result.assets[0];
  return asset
    ? { uri: asset.uri, mimeType: asset.mimeType ?? 'video/mp4', fromCamera: true, durationSec: durationOf(asset) }
    : null;
}

async function fromGallery(): Promise<PickedVideo | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  // The picker gives the duration in milliseconds.
  if (asset.duration && asset.duration / 1000 > MAX_PICKED_SEC) {
    Alert.alert(L().sport.formCheck.tooLong, L().sport.formCheck.tooLongBody);
    return null;
  }
  return { uri: asset.uri, mimeType: asset.mimeType ?? 'video/mp4', fromCamera: false, durationSec: durationOf(asset) };
}

// Only our own copy: a gallery video stays in the gallery.
export function forgetVideo(video: PickedVideo): void {
  if (video.fromCamera && FileSystem.cacheDirectory && video.uri.startsWith(FileSystem.cacheDirectory)) {
    void FileSystem.deleteAsync(video.uri, { idempotent: true }).catch(() => {});
  }
}

// Where to put the phone, from the exercise's name: a fault is only seen
// from the right side (a rounded back from the side, knees caving in from the
// front).
type Tip = keyof ReturnType<typeof L>['sport']['formCheck']['tips'];
const TIPS: Array<[RegExp, Tip]> = [
  [/squat|fente|lunge|presse|leg press|hack|bulgar|step/, 'legs'],
  [/soulev|deadlift|rdl|good morning|hip thrust|pont|rowing|row|tirage horizontal/, 'hinge'],
  [/développé|developpe|bench|press|dips|pompe|push/, 'press'],
  [/traction|pull|tirage|chin/, 'pull'],
  [/curl|élévation|elevation|extension|écarté|ecarte|fly|oiseau/, 'arms'],
];

export function cameraTip(exerciseName: string): string {
  const name = exerciseName.toLowerCase();
  return L().sport.formCheck.tips[TIPS.find(([pattern]) => pattern.test(name))?.[1] ?? 'other'];
}

export interface FormProblem {
  moment: string;
  issue: string;
  fix: string;
}

export interface FormCheck {
  // false: the video doesn't let the exercise be judged (wrong movement, out
  // of frame, too dark); `limits` says why and the lists stay empty.
  readable: boolean;
  repsSeen: number | null;
  good: string[];
  problems: FormProblem[];
  improve: string[];
  limits: string;
  summary: string;
}

const SYSTEM = `Tu es un coach de musculation exigeant et honnête qui regarde la vidéo d'une série de Mel. Tu juges la technique sur ce que tu vois vraiment, jamais sur ce qui est habituel. Ce qui ne se voit pas sous cet angle ou hors du cadre, tu le dis dans limits au lieu de le deviner. Tu ne poses aucun diagnostic médical ; une douleur probable, tu conseilles d'en parler à un professionnel. Tu tutoies Mel, phrases courtes et concrètes.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    readable: { type: 'BOOLEAN' },
    repsSeen: { type: 'INTEGER', nullable: true },
    good: { type: 'ARRAY', items: { type: 'STRING' } },
    problems: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { moment: { type: 'STRING' }, issue: { type: 'STRING' }, fix: { type: 'STRING' } },
        required: ['moment', 'issue', 'fix'],
      },
    },
    improve: { type: 'ARRAY', items: { type: 'STRING' } },
    limits: { type: 'STRING' },
    summary: { type: 'STRING' },
  },
  required: ['readable', 'repsSeen', 'good', 'problems', 'improve', 'limits', 'summary'],
};

const SUMMARY_MAX = 300;

export async function analyzeSet(
  video: PickedVideo,
  clip: Clip | null,
  exercise: Exercise,
  todaySets: WorkoutSet[],
): Promise<FormCheck> {
  const done = todaySets.filter((set) => set.completedAt);
  const logged = done.length
    ? done.map((set, index) => `${index + 1}. ${formatWorkoutSet(set, exercise.trackingType)}`).join(' ; ')
    : 'aucune série cochée encore';
  const notes = (exercise.coachNotes ?? []).map((note) => `- ${note.text}`).join('\n');
  const prompt = `Exercice : ${exercise.name}.
Séries notées aujourd'hui : ${logged}. La vidéo montre l'une d'elles (souvent la dernière), sans que l'on sache laquelle${clip ? ' ; tu n’en vois que la fin, les dernières répétitions, là où la fatigue fait lâcher la technique' : ''}.
${notes ? `Ce que Mel a déjà expliqué sur cet exercice :\n${notes}\n` : ''}
Regarde toute la vidéo, répétition par répétition. Réponds :
- readable : false si la vidéo ne permet pas de juger cet exercice (autre mouvement, corps hors du cadre, trop sombre, trop court) ; alors listes vides et la raison dans limits.
- repsSeen : le nombre de répétitions vues (null si impossible à compter).
- good : ce qui est bien fait, précis (ex. « dos neutre sur toutes les reps », « descente contrôlée »). Rien de flatteur par principe.
- problems : ce qui ne va pas, du plus important au moins important — moment (« 2e rep », « avant-dernière rep », « dernière rep » ou « toutes les reps » — jamais de minutage), issue (ce que tu vois), fix (quoi faire, en une consigne simple). Seulement ce qui se voit clairement ; liste vide si rien.
- improve : ce qui n'est pas faux mais pourrait être mieux (amplitude, tempo, placement, respiration visible) ; liste vide si rien.
- limits : ce que l'angle ou le cadre ne permet pas de juger, et où poser le téléphone la prochaine fois si c'est utile ; vide si tout se voit.
- summary : ${SUMMARY_MAX} caractères au plus, pour le coach qui suit les séances de Mel : l'essentiel de la technique vue ce jour (le défaut principal ou « technique propre »).
${answerIn()}${aiUnits()}`;
  const raw = (await geminiJsonWithVideo(prompt, personalize(SYSTEM, await myFirstName()), SCHEMA, {
    uri: video.uri,
    mimeType: video.mimeType,
    fps: FPS,
    ...(clip && { startSec: clip.startSec, endSec: clip.endSec }),
  })) as Partial<Record<keyof FormCheck, unknown>> | null;
  const texts = (value: unknown) =>
    (Array.isArray(value) ? value : []).filter((item): item is string => typeof item === 'string' && !!item.trim());
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const readable = raw?.readable !== false;
  return {
    readable,
    repsSeen: typeof raw?.repsSeen === 'number' && raw.repsSeen > 0 ? Math.round(raw.repsSeen) : null,
    good: readable ? texts(raw?.good) : [],
    problems: readable
      ? (Array.isArray(raw?.problems) ? raw.problems : [])
          .map((item: Partial<FormProblem> | null) => ({
            moment: text(item?.moment),
            issue: text(item?.issue),
            fix: text(item?.fix),
          }))
          .filter((item) => item.issue)
      : [],
    improve: readable ? texts(raw?.improve) : [],
    limits: text(raw?.limits),
    summary: text(raw?.summary).slice(0, SUMMARY_MAX),
  };
}

// What the coach keeps: read with Mel's explanations after every session.
export function formCheckNote(check: FormCheck): ExerciseCoachNote {
  const body =
    check.summary ||
    check.problems[0]?.issue ||
    (check.good.length ? L().sport.formCheck.noteClean : L().sport.formCheck.noteUnclear);
  return { at: new Date().toISOString(), text: L().sport.formCheck.note(body).slice(0, 400) };
}
