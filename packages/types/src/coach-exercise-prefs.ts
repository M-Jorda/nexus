// Story 32.1 follow-up — what Mel's per-exercise settings mean for the coach.
// Favourite exercises come first; an exercise whose equipment Mel does not
// have is never suggested. Pure: no I/O.

import { TRAINING_EQUIPMENT } from './entities'
import type { ExerciseEquipment, ExerciseSettings } from './exercise-settings'

type ProfileEquipment = (typeof TRAINING_EQUIPMENT)[number]

// The profile item that provides each exercise equipment. `bodyweight` and
// `other` need nothing: always compatible.
const PROFILE_ITEM: Record<ExerciseEquipment, ProfileEquipment | null> = {
  barbell: 'barbell',
  dumbbell: 'dumbbells',
  machine: 'machines',
  cable: 'cables',
  band: 'bands',
  kettlebell: 'kettlebell',
  bodyweight: null,
  other: null,
}

// The filter applies only when Mel declared his equipment (a non-empty list in
// the training profile): nothing declared, nothing excluded. An exercise with
// no equipment set is kept (we do not know).
export function equipmentCompatible(
  settings: ExerciseSettings | null | undefined,
  available: readonly ProfileEquipment[] | null | undefined,
): boolean {
  const needed = settings?.equipment ? PROFILE_ITEM[settings.equipment] : null
  if (!needed || !available || available.length === 0) return true
  return available.includes(needed)
}

interface Preferable {
  name: string
  settings?: ExerciseSettings | null
}

// What the coach may propose: compatible exercises only, favourites first
// (then the given order, which is kept stable).
export function coachCandidates<E extends Preferable>(
  exercises: readonly E[],
  available: readonly ProfileEquipment[] | null | undefined,
): E[] {
  const kept = exercises.filter((exercise) => equipmentCompatible(exercise.settings, available))
  return [...kept.filter((e) => e.settings?.favourite), ...kept.filter((e) => !e.settings?.favourite)]
}

// The proposals of one list in the same spirit: an existing exercise that
// needs absent equipment is dropped, favourites move up (stable otherwise).
export function preferProposals<P extends { exerciseId: string | null }>(
  proposals: readonly P[],
  exercises: ReadonlyArray<{ id: string; settings?: ExerciseSettings | null }>,
  available: readonly ProfileEquipment[] | null | undefined,
): P[] {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]))
  const settingsOf = (proposal: P) => (proposal.exerciseId ? byId.get(proposal.exerciseId)?.settings : null)
  const kept = proposals.filter((proposal) => equipmentCompatible(settingsOf(proposal), available))
  return [...kept.filter((p) => settingsOf(p)?.favourite), ...kept.filter((p) => !settingsOf(p)?.favourite)]
}
