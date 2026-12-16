// Story 27.1: the energy model is shared with the phone — it lives in
// @nexus/types (packages/types/src/energy-model.ts); re-exported here so the
// API's imports and tests keep their path.
export { KCAL_PER_KG, WALKING_NET_KCAL_PER_KG_KM, parseSex, ageOn, restingKcal, stepsNetKcal, estimateEnergy, MIN_SESSION_MET, MAX_SESSION_MET, sessionMetFromHeartRate, workoutNetKcal, workoutOnFootKcal, CLIMB_NET_KCAL_PER_KG_M, cardioMetFromHeartRate, watchSessionNetKcal, watchSessionOnFootKcal } from '@nexus/types'
export type { DayInput, SessionHeartRateForEnergy } from '@nexus/types'
