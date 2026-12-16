import {
  ExerciseTrackingType,
  excludedFromProgress,
  MUSCLE_IDS,
  promptName,
  type Exercise,
  type MuscleId,
  type TrainingProfile,
  type WorkoutLog,
} from '@nexus/types';
import { aiJson } from '../ai/ai-json';
import { myFirstName } from '../lib/user-name';
import { MUSCLE_LABELS } from '../lib/muscles';
import { describeProfile } from '../lib/training-profile';
import { formatWorkoutSet, isFinished } from '../lib/training-format';
import { toNameKey } from '../offline/name-key';
import * as trainingRepo from '../offline/training-repo';
import { muscleVolume } from './coach-ai';
import { CATALOG_IDS } from './exercise-catalog-ids';
import { listOccurrencesBetween } from '../offline/events-repo';
import { addDaysKey } from '../lib/week';
import { L } from '../i18n';
import { aiUnits, answerIn } from '../i18n/ai-language';

// Mel, 2026-10-06 — the AI coach plans: a whole session from the training
// profile, the last sessions and the muscle balance; or, from the review of
// the last session of the same name, today's session adjusted — within its
// own body region (Mel follows a split: the other regions rest today, and
// tomorrow's session must not start tired). The sessions planned in the
// calendar for the next days are taken into account. Mel's exercises first, else free-exercise-db's; everything the AI
// answers is checked here before it can become a session.

const KNOWN_MUSCLES = new Set<string>(MUSCLE_IDS);
const CATALOG = new Set(CATALOG_IDS);
const TRACKING = new Set<string>(Object.values(ExerciseTrackingType));
const RECENT_SESSIONS = 10;

export interface PlannedExercise {
  // One of Mel's exercises, or null for a new one (from the base).
  exerciseId: string | null;
  catalogId: string | null;
  name: string;
  trackingType: ExerciseTrackingType;
  sets: number;
  reps: number | null;
  durationSec: number | null;
  weightKg: number | null;
  restSec: number | null;
  why: string;
  primary: MuscleId[];
  secondary: MuscleId[];
}

export interface SessionPlan {
  name: string;
  summary: string;
  exercises: PlannedExercise[];
}

export interface BalanceFocus {
  sessionName: string;
  under: MuscleId[];
  over: MuscleId[];
  // The session (today's, of the same name) the adjustment is for.
  workoutId: string;
}

const MUSCLE_ENUM = { type: 'STRING', enum: [...MUSCLE_IDS] };
const SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    summary: { type: 'STRING' },
    exercises: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          exerciseId: { type: 'STRING' },
          catalogId: { type: 'STRING' },
          name: { type: 'STRING' },
          trackingType: { type: 'STRING', enum: [...TRACKING] },
          sets: { type: 'INTEGER' },
          reps: { type: 'INTEGER' },
          durationSec: { type: 'INTEGER' },
          weightKg: { type: 'NUMBER' },
          restSec: { type: 'INTEGER' },
          why: { type: 'STRING' },
          primary: { type: 'ARRAY', items: MUSCLE_ENUM },
          secondary: { type: 'ARRAY', items: MUSCLE_ENUM },
        },
        required: ['exerciseId', 'catalogId', 'name', 'trackingType', 'sets', 'why', 'primary', 'secondary'],
      },
    },
  },
  required: ['name', 'summary', 'exercises'],
};

const SYSTEM = `Tu es le coach de musculation de Mel, dans son application NEXUS. Tu tutoies, concret et bref.
Tu composes des séances réalistes et sûres : échauffement compris dans le temps, volume adapté au niveau, matériel et lieu respectés à la lettre (jamais un exercice qui demande un matériel absent), contraintes et douleurs signalées prises au sérieux.
Tu privilégies les exercices que Mel connaît déjà (leur "exerciseId"), sinon un exercice de la base (son "catalogId" exact, et un nom clair). Tu n'inventes aucun identifiant. Le genre de Mel n'est pas précisé : aucun accord masculin ou féminin qui se rapporte à Mel.`;

const clamp = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;

function muscles(raw: unknown): MuscleId[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((id): id is MuscleId => KNOWN_MUSCLES.has(id as string)))] : [];
}

// The sessions planned in the calendar for today and the next 3 days.
async function upcoming(today: string): Promise<string[]> {
  // Mel, 2026-10-21: the weekly rules expanded (listEventsBetween missed them).
  const occurrences = await listOccurrencesBetween(today, addDaysKey(today, 3)).catch(() => []);
  return occurrences
    .filter(({ event }) => event.kind === 'workout')
    .map(({ event, date }) => `${date}${event.startTime ? ` ${event.startTime}` : ''} : « ${event.title} »`);
}

async function context(): Promise<{ exercises: Exercise[]; lines: string[]; recent: string[] }> {
  const exercises = await trainingRepo.listExercises();
  const workouts = (await trainingRepo.listWorkouts()).filter(isFinished);
  const lastOf = new Map<string, string>();
  for (const workout of workouts) {
    for (const entry of workout.exercises) {
      const done = entry.sets.filter((set) => set.completedAt !== null);
      if (lastOf.has(entry.exercise.id) || done.length === 0 || excludedFromProgress(entry.section)) continue;
      lastOf.set(
        entry.exercise.id,
        `${workout.date} : ${done.map((set) => formatWorkoutSet(set, entry.exercise.trackingType)).join(' ; ')}`,
      );
    }
  }
  const lines = exercises.map((exercise) =>
    [
      exercise.id,
      exercise.name,
      exercise.trackingType,
      exercise.muscles ? exercise.muscles.primary.map((muscle) => MUSCLE_LABELS[muscle]).join('/') : '?',
      lastOf.get(exercise.id) ?? 'jamais fait',
    ].join(' | '),
  );
  const recent = workouts.slice(0, RECENT_SESSIONS).map((workout: WorkoutLog) => {
    const volume = [...muscleVolume(workout).entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([muscle, sets]) => `${MUSCLE_LABELS[muscle]} ${String(sets).replace('.', ',')}`)
      .join(', ');
    return `${workout.date} « ${workout.name} » : ${volume || 'muscles inconnus'}`;
  });
  return { exercises, lines, recent };
}

export async function planSession(input: {
  profile: TrainingProfile | null | undefined;
  focus?: BalanceFocus;
  today: string;
}): Promise<SessionPlan> {
  const { exercises, lines, recent } = await context();
  const upcomingSessions = await upcoming(input.today);
  const current = input.focus ? await trainingRepo.getWorkoutTree(input.focus.workoutId) : null;
  const who = promptName(await myFirstName());
  const ask = input.focus
    ? `Aujourd'hui, ${who} fait sa séance « ${input.focus.sessionName} ». La dernière fois, le coach a noté, DANS LE BUT de cette séance, des muscles trop peu travaillés : ${input.focus.under.map((m) => MUSCLE_LABELS[m]).join(', ') || 'aucun'} ; et trop travaillés : ${input.focus.over.map((m) => MUSCLE_LABELS[m]).join(', ') || 'aucun'}.
Exercices déjà prévus dans la séance d'aujourd'hui : ${current?.exercises.map((entry) => `${entry.exercise.name} (id ${entry.exercise.id})`).join(', ') || 'aucun'}.
Propose la séance d'aujourd'hui AJUSTÉE, en entier : garde ce qui sert le but (avec son "exerciseId"), remplace ou ajoute de quoi travailler les muscles en défaut, et allège ceux en excès (moins de séries, ou un exercice qui les sollicite moins). Reste dans la MÊME région du corps : ${who} suit un programme découpé, les autres régions se reposent aujourd'hui pour être fraîches à leur tour — n'ajoute jamais d'exercice pour une autre région. "name" : « ${input.focus.sessionName} » ; "summary" : 1 ou 2 phrases sur ce qui change et pourquoi.`
    : `Compose la prochaine séance de ${who} (aujourd'hui : ${input.today}) : elle sert ses objectifs, tient dans son temps, et équilibre les muscles sur la semaine. Récupération : un muscle très travaillé ces dernières 48 h ne se recharge pas lourdement aujourd'hui ; et ne charge pas les muscles d'une séance prévue demain ou après-demain (voir ci-dessous) — elle doit commencer fraîche. Si ${who} suit un découpage visible dans ses dernières séances (haut / bas, poussée / tirage…), propose la suite logique. 4 à 8 exercices. "name" : un nom court (ex. « Haut du corps — tirage ») ; "summary" : 1 ou 2 phrases sur le pourquoi.`;
  const { value } = await aiJson(
    `Profil sportif de ${who} :
${describeProfile(input.profile)}

Ses exercices (id | nom | type de suivi | muscles principaux | dernière fois) :
${lines.join('\n') || 'aucun'}

Ses dernières séances (séries par muscle) :
${recent.join('\n') || 'aucune'}

Séances prévues au calendrier ces prochains jours :
${upcomingSessions.join('\n') || 'aucune'}

${ask}

Pour chaque exercice : "exerciseId" (un id de la liste ci-dessus, ou "" si c'est un exercice nouveau), "catalogId" (pour un exercice nouveau : un identifiant EXACT de la base ci-dessous, sinon ""), "name" (son nom, dans la langue demandée), "trackingType" (WEIGHT_REPS avec une charge, BODYWEIGHT_REPS au poids du corps, DURATION pour un maintien), "sets", "reps" (0 pour un maintien), "durationSec" (0 sauf maintien), "weightKg" (charge visée d'après la dernière fois, 0 sans charge), "restSec", "why" (une phrase), "primary" et "secondary" (muscles, identifiants de la liste ${MUSCLE_IDS.join(', ')}).

${answerIn()}${aiUnits()}

Base d'exercices (identifiants) : ${CATALOG_IDS.join(' ')}`,
    SYSTEM,
    SCHEMA,
  );

  const answer = (value ?? {}) as { name?: unknown; summary?: unknown; exercises?: unknown };
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const planned: PlannedExercise[] = [];
  for (const raw of Array.isArray(answer.exercises) ? (answer.exercises as Array<Record<string, unknown>>) : []) {
    const existing = typeof raw.exerciseId === 'string' ? byId.get(raw.exerciseId) : undefined;
    const catalogId = typeof raw.catalogId === 'string' && CATALOG.has(raw.catalogId) ? raw.catalogId : null;
    const name = existing?.name ?? (typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : '');
    const trackingType = existing?.trackingType ?? (TRACKING.has(raw.trackingType as string) ? raw.trackingType : null);
    // A new exercise needs a name and a type; one of Mel's is enough as is.
    if (!name || !trackingType) continue;
    const durationSec = clamp(raw.durationSec, 5, 3_600);
    const reps = clamp(raw.reps, 1, 100);
    planned.push({
      exerciseId: existing?.id ?? null,
      catalogId: existing ? (existing.muscles?.catalogId ?? null) : catalogId,
      name,
      trackingType: trackingType as ExerciseTrackingType,
      sets: clamp(raw.sets, 1, 10) ?? 3,
      reps: trackingType === ExerciseTrackingType.DURATION ? null : (reps ?? 10),
      durationSec: trackingType === ExerciseTrackingType.DURATION ? (durationSec ?? 30) : null,
      weightKg: trackingType === ExerciseTrackingType.WEIGHT_REPS ? clamp(raw.weightKg, 0.5, 500) : null,
      restSec: clamp(raw.restSec, 0, 600),
      why: typeof raw.why === 'string' ? raw.why.trim() : '',
      primary: existing?.muscles?.primary ?? muscles(raw.primary),
      secondary: existing?.muscles?.secondary ?? muscles(raw.secondary),
    });
  }
  if (planned.length === 0) throw new Error(L().sport.planner.noSession);
  return {
    name:
      typeof answer.name === 'string' && answer.name.trim()
        ? answer.name.trim().slice(0, 100)
        : L().sport.planner.defaultName,
    summary: typeof answer.summary === 'string' ? answer.summary.trim() : '',
    exercises: planned,
  };
}

// The plan becomes a session with its sets laid out (not checked). A new
// exercise is created with its muscles and catalog entry, or found again by
// name (an archived one comes back).
export async function createPlannedSession(plan: SessionPlan, date: string): Promise<string> {
  const workoutId = await trainingRepo.createWorkout({ name: plan.name, date });
  await addPlannedExercises(workoutId, plan.exercises);
  return workoutId;
}

async function addPlannedExercises(workoutId: string, items: PlannedExercise[]): Promise<void> {
  const all = await trainingRepo.listExercises({ includeArchived: true });
  for (const item of items) {
    let exerciseId = item.exerciseId;
    if (!exerciseId) {
      const same = all.find((exercise) => toNameKey(exercise.name) === toNameKey(item.name));
      if (same) {
        exerciseId = same.id;
        if (same.archived) await trainingRepo.updateExercise(same.id, { archived: false });
      } else {
        exerciseId = await trainingRepo.createExercise({
          name: item.name,
          trackingType: item.trackingType,
          restSeconds: item.restSec,
        });
        await trainingRepo.setExerciseMuscles(exerciseId, {
          primary: item.primary,
          secondary: item.secondary,
          by: 'ai',
          catalogId: item.catalogId,
        });
      }
    }
    const entryId = await trainingRepo.addExercise(workoutId, exerciseId);
    for (let i = 0; i < item.sets; i += 1) {
      await trainingRepo.upsertSet(
        { workoutExerciseId: entryId },
        { reps: item.reps, weightKg: item.weightKg, durationSec: item.durationSec },
      );
    }
  }
}

// Mel, 2026-10-06 — the adjusted session applied to today's: the new
// exercises added with their sets laid out; the ones the plan leaves out
// removed — only if none of their sets is checked (nothing done is lost).
// Story 30.2: the plan is the training's — the warm-up, skill work and
// stretches laid out stay as they are.
const planned = (workout: WorkoutLog) => workout.exercises.filter((entry) => !excludedFromProgress(entry.section));

export function planChanges(plan: SessionPlan, workout: WorkoutLog): { removed: string[] } {
  const kept = new Set(plan.exercises.map((item) => item.exerciseId).filter(Boolean));
  return {
    removed: planned(workout)
      .filter((entry) => !kept.has(entry.exercise.id) && entry.sets.every((set) => set.completedAt === null))
      .map((entry) => entry.exercise.name),
  };
}

export async function applyPlanToWorkout(plan: SessionPlan, workoutId: string): Promise<void> {
  const workout = await trainingRepo.getWorkoutTree(workoutId);
  if (!workout) throw new Error(L().sport.planner.notFound);
  const kept = new Set(plan.exercises.map((item) => item.exerciseId).filter(Boolean));
  for (const entry of planned(workout)) {
    if (!kept.has(entry.exercise.id) && entry.sets.every((set) => set.completedAt === null)) {
      await trainingRepo.removeExercise(entry.id);
    }
  }
  const present = new Set(planned(workout).map((entry) => entry.exercise.id));
  const fresh = plan.exercises.filter((item) => !item.exerciseId || !present.has(item.exerciseId));
  await addPlannedExercises(workoutId, fresh);
}
