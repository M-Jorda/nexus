import type { ExerciseTrackingType, WorkoutSet } from '@nexus/types';
import { database } from '../offline/database';
import { L } from '../i18n';

// Mel, 2026-09-29: any exercise can log any field — a load on a hold, a time
// on a lift… The tracking type gives the fields always shown (and the one a
// completed set needs); the others are added per exercise from its ⋯ menu,
// remembered on the phone, and shown anyway wherever a set has a value.
// Mel, 2026-10-17 — « tous les exos ne sont pas entièrement modifiables »:
// any field can be removed too, the type's own included (no load on a
// push-up); a removed field comes back only while this session holds a value
// in it, and one field always stays.
// Mel, 2026-10-23 — « variant »: a set's « Tempo 3-2-1 », « 1½ »… (text, not
// a number), added from the ⋯ menu on the few exercises that use it.
// Story 30.2 — « hold » (a skill's best hold) is only skill work's: never in
// the ⋯ menu's list.
export type SetField = 'reps' | 'load' | 'duration' | 'km' | 'elevation' | 'variant' | 'hold';

export const SET_FIELDS: readonly SetField[] = ['reps', 'load', 'duration', 'km', 'elevation', 'variant'];

// Read when shown, in the language in use.
export const SET_FIELD_LABELS: Readonly<Record<SetField, string>> = {
  get reps() {
    return L().sport.setFields.reps;
  },
  get load() {
    return L().sport.setFields.load;
  },
  get duration() {
    return L().sport.setFields.duration;
  },
  get km() {
    return L().sport.setFields.km;
  },
  get elevation() {
    return L().sport.setFields.elevation;
  },
  get variant() {
    return L().sport.setFields.variant;
  },
  get hold() {
    return L().sport.setFields.hold;
  },
};

// Skill work, whatever the exercise's type: practice time (needed to check a
// set), best hold and attempts.
export const SKILL_FIELDS: readonly SetField[] = ['duration', 'hold', 'reps'];

export const BASE_SET_FIELDS: Record<ExerciseTrackingType, readonly SetField[]> = {
  WEIGHT_REPS: ['reps', 'load'],
  BODYWEIGHT_REPS: ['reps', 'load'],
  DURATION: ['duration'],
  DISTANCE: ['km', 'duration', 'elevation'],
};

const VALUE_OF: Record<SetField, (set: WorkoutSet) => number | string | null> = {
  reps: (set) => set.reps,
  load: (set) => set.weightKg,
  duration: (set) => set.durationSec,
  km: (set) => set.distanceM,
  elevation: (set) => set.elevationM,
  variant: (set) => set.variant ?? null,
  hold: (set) => set.holdSec ?? null,
};

const key = (exerciseId: string) => `training.fields.${exerciseId}`;
const hiddenKey = (exerciseId: string) => `training.hidden.${exerciseId}`;

async function readFields(storageKey: string): Promise<SetField[]> {
  const raw = await database.localStorage.get<string>(storageKey).catch(() => null);
  return raw ? raw.split(',').filter((field): field is SetField => (SET_FIELDS as string[]).includes(field)) : [];
}

async function writeFields(storageKey: string, fields: readonly SetField[]): Promise<void> {
  if (fields.length > 0) await database.localStorage.set(storageKey, fields.join(','));
  else await database.localStorage.remove(storageKey);
}

// The fields added to an exercise, and the ones removed from it.
export interface FieldChoice {
  chosen: SetField[];
  hidden: SetField[];
}

export async function getFieldChoice(exerciseId: string): Promise<FieldChoice> {
  const [chosen, hidden] = await Promise.all([readFields(key(exerciseId)), readFields(hiddenKey(exerciseId))]);
  return { chosen, hidden };
}

export async function setFieldChoice(exerciseId: string, choice: FieldChoice): Promise<void> {
  await Promise.all([writeFields(key(exerciseId), choice.chosen), writeFields(hiddenKey(exerciseId), choice.hidden)]);
}

// The set column behind each number field (the variant is cleared on its own).
export const SET_FIELD_METRIC = {
  reps: 'reps',
  load: 'weightKg',
  duration: 'durationSec',
  km: 'distanceM',
  elevation: 'elevationM',
  hold: 'holdSec',
} as const satisfies Record<Exclude<SetField, 'variant'>, keyof WorkoutSet>;

// The fields holding a value in these sets.
export function filledSetFields(sets: readonly WorkoutSet[]): SetField[] {
  return SET_FIELDS.filter((field) => sets.some((set) => VALUE_OF[field](set) !== null));
}

// The fields a set row shows: the type's own first, then the added ones in a
// fixed order — the chosen ones and any holding a value now or last time,
// less the ones removed (unless this session holds a value there). Never none.
export function shownSetFields(
  trackingType: ExerciseTrackingType,
  choice: FieldChoice,
  current: readonly WorkoutSet[],
  previous: readonly WorkoutSet[],
): SetField[] {
  const base = BASE_SET_FIELDS[trackingType];
  const holds = (sets: readonly WorkoutSet[], field: SetField) => sets.some((set) => VALUE_OF[field](set) !== null);
  const ordered = [...base, ...SET_FIELDS.filter((field) => !base.includes(field))];
  const shown = ordered.filter(
    (field) =>
      holds(current, field) ||
      (!choice.hidden.includes(field) &&
        (base.includes(field) || choice.chosen.includes(field) || holds(previous, field))),
  );
  return shown.length > 0 ? shown : [base[0]!];
}

// The choice once a field is added (true) or removed (false).
export function toggledChoice(
  trackingType: ExerciseTrackingType,
  choice: FieldChoice,
  field: SetField,
  show: boolean,
): FieldChoice {
  const base = BASE_SET_FIELDS[trackingType].includes(field);
  const chosen = choice.chosen.filter((item) => item !== field);
  const hidden = choice.hidden.filter((item) => item !== field);
  return show ? { chosen: base ? chosen : [...chosen, field], hidden } : { chosen, hidden: [...hidden, field] };
}

// Whether these sets hold a value in the field.
export function holdsField(sets: readonly WorkoutSet[], field: SetField): boolean {
  return sets.some((set) => VALUE_OF[field](set) !== null);
}
