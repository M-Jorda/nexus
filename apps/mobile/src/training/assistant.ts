import type { Exercise, WorkoutExercise, WorkoutLog, WorkoutSet } from '@nexus/types';
import {
  addExercise,
  createWorkout,
  deleteSet,
  deleteWorkout,
  listExercises,
  listWorkouts,
  updateWorkoutInfo,
  upsertSet,
} from '../offline/training-repo';
import { copyRows, restoreTrainingRows } from '../offline/restore';
import {
  addDays,
  changed,
  changeOp,
  createOp,
  dayName,
  DAY,
  deleteOp,
  kg,
  list,
  num,
  NUMBER,
  STRING,
  text,
  type AssistantItem,
  type AssistantProvider,
} from '../assistant/kit';
import { L } from '../i18n';

// Mel, 2026-10-12 / 2026-11-04 — Sport for the assistant: the sessions done
// these last weeks, each set with its own ref (« S1.2.3 »: session 1,
// exercise 2, set 3) to change or delete, and a session to prepare from the
// catalogue.

const SESSION_DAYS = 28;
const MAX_SESSIONS = 10;

// « 8 × 80 kg », « 45 s », « 2000 m »: a set as read.
function setText(set: Pick<WorkoutSet, 'reps' | 'weightKg' | 'durationSec' | 'distanceM'>): string {
  const texts = L().assistant.set;
  const parts = [
    set.reps !== null
      ? set.weightKg !== null
        ? texts.repsWeight(set.reps, kg(set.weightKg))
        : texts.reps(set.reps)
      : '',
    set.reps === null && set.weightKg !== null ? texts.weight(kg(set.weightKg)) : '',
    set.durationSec !== null ? texts.seconds(set.durationSec) : '',
    set.distanceM !== null ? texts.meters(set.distanceM) : '',
  ].filter(Boolean);
  return parts.join(', ') || texts.empty;
}

// For the AI, always the same (« 8 × 80 kg »).
function setForAi(set: WorkoutSet): string {
  const parts = [
    set.reps !== null ? `${set.reps}${set.weightKg !== null ? ` × ${set.weightKg} kg` : ' reps'}` : '',
    set.reps === null && set.weightKg !== null ? `${set.weightKg} kg` : '',
    set.durationSec !== null ? `${set.durationSec} s` : '',
    set.distanceM !== null ? `${set.distanceM} m` : '',
  ].filter(Boolean);
  return parts.join(', ') || 'vide';
}

function workoutItem(workout: WorkoutLog): AssistantItem {
  const label = L().assistant.item.workout(workout.name, dayName(workout.date));
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        const entryIds = workout.exercises.map((entry) => entry.id);
        return deleteOp(
          label,
          async () => [
            ...(await copyRows('workout_logs', [workout.id])),
            ...(await copyRows('workout_exercises', [workout.id], 'workout_log_id')),
            ...(await copyRows('workout_sets', entryIds, 'workout_exercise_id')),
          ],
          () => deleteWorkout(workout.id),
          restoreTrainingRows,
        );
      }
      if (action !== 'update') return null;
      const name = text(change.name, 100) || workout.name;
      const date = changed(change.date, DAY) ?? workout.date;
      const effort = num(change.effort, 10);
      const perceivedEffort = effort !== null ? Math.max(1, Math.round(effort)) : workout.perceivedEffort;
      if (name === workout.name && date === workout.date && perceivedEffort === workout.perceivedEffort) return null;
      const before = { name: workout.name, date: workout.date, perceivedEffort: workout.perceivedEffort };
      return changeOp(
        label,
        () => updateWorkoutInfo(workout.id, { name, date, perceivedEffort }),
        L().assistant.made.workoutChanged(name, dayName(date), perceivedEffort),
        () => updateWorkoutInfo(workout.id, before),
      );
    },
  };
}

function setItem(workout: WorkoutLog, entry: WorkoutExercise, set: WorkoutSet, number: number): AssistantItem {
  const label = L().assistant.item.set(number, entry.exercise.name, workout.name, dayName(workout.date));
  return {
    label,
    change: (change) => {
      const action = text(change.action, 10);
      if (action === 'delete') {
        return deleteOp(
          label,
          () => copyRows('workout_sets', [set.id]),
          () => deleteSet(set.id),
          restoreTrainingRows,
        );
      }
      if (action !== 'update') return null;
      const reps = num(change.reps, 1_000);
      const weightKg = num(change.weightKg, 1_000);
      const next = {
        ...(reps !== null && reps !== set.reps && { reps: Math.round(reps) }),
        ...(weightKg !== null && weightKg !== set.weightKg && { weightKg }),
      };
      if (Object.keys(next).length === 0) return null;
      const before = { reps: set.reps, weightKg: set.weightKg };
      return changeOp(
        label,
        () => upsertSet({ setId: set.id }, next),
        L().assistant.made.setChanged(setText({ ...set, ...next })),
        () => upsertSet({ setId: set.id }, before),
      );
    },
  };
}

export const sportAssistant: AssistantProvider = {
  feature: 'sport',
  schema: {
    workouts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: STRING,
          date: STRING,
          exercises: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                exerciseId: STRING,
                sets: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: { reps: NUMBER, weightKg: NUMBER, durationSec: NUMBER, distanceM: NUMBER },
                    required: ['reps', 'weightKg', 'durationSec', 'distanceM'],
                  },
                },
              },
              required: ['exerciseId', 'sets'],
            },
          },
        },
        required: ['name', 'date', 'exercises'],
      },
    },
  },
  // Mel, 2026-10-12: a session's felt effort (1–10), a set's reps.
  changeFields: { name: STRING, effort: NUMBER, reps: NUMBER, weightKg: NUMBER },
  read: async ({ today, refAs }) => {
    const [workouts, exercises] = await Promise.all([
      listWorkouts().catch(() => [] as WorkoutLog[]),
      listExercises().catch(() => [] as Exercise[]),
    ]);
    const since = addDays(today, -SESSION_DAYS);
    const done = workouts.filter((workout) => workout.endedAt !== null && workout.date >= since).slice(0, MAX_SESSIONS);
    const sessions = done.map((workout, index) => {
      const key = `S${index + 1}`;
      refAs(key, workoutItem(workout));
      const lines = workout.exercises.map((entry, entryIndex) => {
        const sets = entry.sets
          .filter((set) => set.completedAt !== null)
          .map((set, setIndex) => {
            const setKey = `${key}.${entryIndex + 1}.${setIndex + 1}`;
            refAs(setKey, setItem(workout, entry, set, setIndex + 1));
            return `${setKey} ${setForAi(set)}`;
          });
        return `   ${entry.exercise.name} : ${sets.join(' ; ') || '(aucune série faite)'}`;
      });
      return [`${key} | ${workout.date} | ${workout.name} | ${workout.perceivedEffort ?? '—'}`, ...lines].join('\n');
    });
    return {
      lines: [
        `\nSéances faites ces ${SESSION_DAYS} derniers jours (ref | date | nom | effort /10 ; puis exercice : séries) :`,
        sessions.join('\n') || '(aucune)',
        '\nExercices du catalogue (id | nom | type) :',
        exercises.map((exercise) => `${exercise.id} | ${exercise.name} | ${exercise.trackingType}`).join('\n') ||
          '(aucun)',
      ],
      kept: new Set(exercises.map((exercise) => exercise.id)),
    };
  },
  creates: () => [
    '- workouts : une séance de muscu préparée (pas commencée) : name, date, et des exercices pris UNIQUEMENT dans le catalogue ci-dessus (exerciseId exact), chacun avec ses séries (reps, weightKg ; 0 quand sans objet ; durationSec ou distanceM pour les exercices DURATION / DISTANCE).',
  ],
  changes: 'name, date, effort (1 à 10) pour une séance « S1 » ; reps, weightKg pour une série « S1.2.3 »',
  build: (answer, { today, kept, skip }) => {
    const catalog = kept instanceof Set ? (kept as Set<string>) : new Set<string>();
    return list(answer.workouts).flatMap((workout) => {
      const name = text(workout.name, 80);
      const date = DAY.test(text(workout.date, 10)) ? text(workout.date, 10) : today;
      const entries = list(workout.exercises).filter((entry) => catalog.has(text(entry.exerciseId, 64)));
      if (!name || entries.length === 0) {
        skip();
        return [];
      }
      if (entries.length < list(workout.exercises).length) skip();
      return [
        createOp(L().assistant.made.workout(name, dayName(date), entries.length), async () => {
          const id = await createWorkout({ name, date });
          for (const entry of entries) {
            const entryId = await addExercise(id, text(entry.exerciseId, 64));
            for (const set of list(entry.sets).slice(0, 10)) {
              const values = {
                reps: num(set.reps, 1_000),
                weightKg: num(set.weightKg, 1_000),
                durationSec: num(set.durationSec, 86_400),
                distanceM: num(set.distanceM, 1_000_000),
              };
              if (Object.values(values).some((v) => v !== null))
                await upsertSet({ workoutExerciseId: entryId }, values);
            }
          }
          return () => deleteWorkout(id);
        }),
      ];
    });
  },
};
