import type { ExerciseTrackingType } from '@prisma/client'

interface CatalogExercise {
  name: string
  trackingType: ExerciseTrackingType
  restSeconds: number | null
}

// Default rest (seconds) feeding the mobile rest timer (FR-30): longer for
// heavy compound lifts, none for cardio (a run has no "next set").
const HEAVY = 120
const STANDARD = 90
const HOLD = 60

function group(trackingType: ExerciseTrackingType, restSeconds: number | null, names: string[]): CatalogExercise[] {
  return names.map((name) => ({ name, trackingType, restSeconds }))
}

// Seeded per user, lazily, by exercise-service.ts::list. Names are French
// (UI is French-only in V1) and must stay unique — they're the seed's
// idempotency key (Exercise @@unique([userId, name])).
export const EXERCISE_CATALOG: readonly CatalogExercise[] = [
  ...group('WEIGHT_REPS', HEAVY, ['Développé couché', 'Développé militaire', 'Squat', 'Soulevé de terre', 'Rowing barre']),
  ...group('WEIGHT_REPS', STANDARD, [
    'Développé incliné haltères',
    'Soulevé de terre roumain',
    'Rowing haltère',
    'Tirage vertical',
    'Tirage horizontal',
    'Presse à cuisses',
    'Fentes haltères',
    'Hip thrust',
    'Curl biceps',
    'Curl marteau',
    'Extension triceps poulie',
    'Élévations latérales',
    'Écarté poulie',
    'Face pull',
    'Leg curl',
    'Leg extension',
    'Mollets debout',
  ]),
  ...group('BODYWEIGHT_REPS', STANDARD, [
    'Tractions',
    'Tractions supination',
    'Pompes',
    'Pompes diamant',
    'Pompes déclinées',
    'Dips',
    'Muscle-up',
    'Squat au poids du corps',
    'Pistol squat',
    'Fentes sautées',
    'Relevés de jambes suspendu',
    'Toes to bar',
    'Burpees',
    'Australian pull-ups',
    'Pike push-ups',
    'Handstand push-ups',
  ]),
  ...group('DURATION', HOLD, [
    'Gainage',
    'Gainage latéral',
    'L-sit',
    'Hollow body hold',
    'Planche (tuck)',
    'Front lever (tuck)',
    'Poirier',
    'Dead hang',
    'Chaise',
    'Corde à sauter',
  ]),
  ...group('DISTANCE', null, ['Course à pied', 'Vélo', 'Rameur', 'Marche', 'Natation']),
]
