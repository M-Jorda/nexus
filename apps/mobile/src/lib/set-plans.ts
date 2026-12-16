// Mel, 2026-12-03 — « je fais des push-ups ladder : 14, 1, 13, 2… 8, 7,
// j'aimerais juste rentrer 14 », then « toutes tes propositions »: an
// exercise's sets written from one or two numbers (the ⋯ menu's « Générer »).
//   ladder   — top 14: 14, 1, 13, 2 … 8, 7 (as many sets as the top)
//   pyramid  — top 5: 1, 2, 3, 4, 5, 4, 3, 2, 1
//   rising   — from 2 to 10 by 2: 2, 4, 6, 8, 10 (from above: going down)
//   setsReps — 5 × 5
//   total    — 100 reps in 6 sets: 17, 17, 17, 17, 16, 16 (what is left shown)
//   drop     — 4 sets from 60 kg, −20 % each: 60, 48, 38.5, 30.5 kg
export type SetPlanKind = 'ladder' | 'pyramid' | 'rising' | 'setsReps' | 'total' | 'drop';

export const SET_PLAN_KINDS: readonly SetPlanKind[] = ['ladder', 'pyramid', 'rising', 'setsReps', 'total', 'drop'];

export const MAX_PLANNED_SETS = 50;
const MAX_REPS = 1_000;

export interface PlannedSet {
  reps?: number;
  weightKg?: number;
}

// The numbers each plan asks for, in order; `optional` may stay empty.
export type PlanField = 'top' | 'from' | 'to' | 'step' | 'sets' | 'reps' | 'total' | 'load' | 'dropPct';

export const PLAN_FIELDS: Readonly<
  Record<SetPlanKind, ReadonlyArray<{ field: PlanField; initial: string; optional?: boolean }>>
> = {
  ladder: [{ field: 'top', initial: '' }],
  pyramid: [{ field: 'top', initial: '' }],
  rising: [
    { field: 'from', initial: '1' },
    { field: 'to', initial: '' },
    { field: 'step', initial: '1' },
  ],
  setsReps: [
    { field: 'sets', initial: '' },
    { field: 'reps', initial: '' },
  ],
  total: [
    { field: 'total', initial: '' },
    { field: 'sets', initial: '' },
  ],
  drop: [
    { field: 'sets', initial: '4' },
    { field: 'load', initial: '' },
    { field: 'dropPct', initial: '20' },
    { field: 'reps', initial: '', optional: true },
  ],
};

const count = (value: number | undefined, max: number): number | null =>
  value !== undefined && Number.isInteger(value) && value >= 1 && value <= max ? value : null;

// The sets, or [] when the numbers don't make a plan. `values.load` is in kg;
// `roundLoad` brings a dropped load to what a gym has (0.5 kg by default).
export function planSets(
  kind: SetPlanKind,
  values: Partial<Record<PlanField, number>>,
  roundLoad: (kg: number) => number = (kg) => Math.round(kg * 2) / 2,
): PlannedSet[] {
  const reps = (list: number[]): PlannedSet[] =>
    list.length <= MAX_PLANNED_SETS ? list.map((value) => ({ reps: value })) : [];
  switch (kind) {
    case 'ladder': {
      const top = count(values.top, MAX_PLANNED_SETS);
      if (top === null) return [];
      const list: number[] = [];
      for (let high = top, low = 1; low <= high; high -= 1, low += 1) {
        list.push(high);
        if (low !== high) list.push(low);
      }
      return reps(list);
    }
    case 'pyramid': {
      const top = count(values.top, MAX_REPS);
      if (top === null) return [];
      return reps([...Array.from({ length: top }, (_, i) => i + 1), ...Array.from({ length: top - 1 }, (_, i) => top - 1 - i)]);
    }
    case 'rising': {
      const from = count(values.from, MAX_REPS);
      const to = count(values.to, MAX_REPS);
      const step = count(values.step ?? 1, MAX_REPS);
      if (from === null || to === null || step === null) return [];
      const direction = to >= from ? 1 : -1;
      const list: number[] = [];
      for (let value = from; direction > 0 ? value <= to : value >= to; value += direction * step) {
        list.push(value);
        if (list.length > MAX_PLANNED_SETS) return [];
      }
      return reps(list);
    }
    case 'setsReps': {
      const sets = count(values.sets, MAX_PLANNED_SETS);
      const each = count(values.reps, MAX_REPS);
      return sets === null || each === null ? [] : reps(Array.from({ length: sets }, () => each));
    }
    case 'total': {
      const total = count(values.total, MAX_REPS * MAX_PLANNED_SETS);
      const sets = count(values.sets, MAX_PLANNED_SETS);
      if (total === null || sets === null || total < sets) return [];
      const base = Math.floor(total / sets);
      return reps(Array.from({ length: sets }, (_, i) => base + (i < total % sets ? 1 : 0)));
    }
    case 'drop': {
      const sets = count(values.sets, MAX_PLANNED_SETS);
      const load = values.load;
      const pct = values.dropPct;
      if (sets === null || load === undefined || !(load > 0) || load > 1_000) return [];
      if (pct === undefined || !(pct > 0) || pct >= 100) return [];
      const each = values.reps === undefined ? null : count(values.reps, MAX_REPS);
      if (values.reps !== undefined && each === null) return [];
      return Array.from({ length: sets }, (_, i) => ({
        weightKg: i === 0 ? load : roundLoad(load * (1 - pct / 100) ** i),
        ...(each !== null && { reps: each }),
      }));
    }
  }
}

// Mel, 2026-12-03 — EMOM: a set at the top of every interval, counted from
// the exercise's first set. Checking one, the rest runs to the next top —
// at least `minRest` seconds away, or the one after.
export function emomRestSeconds(anchorMs: number, nowMs: number, everySec: number, minRest = 3): number {
  const every = everySec * 1000;
  const elapsed = Math.max(0, nowMs - anchorMs);
  let next = anchorMs + (Math.floor(elapsed / every) + 1) * every;
  if (next - nowMs < minRest * 1000) next += every;
  return Math.round((next - nowMs) / 1000);
}
