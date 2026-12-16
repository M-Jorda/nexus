export enum Frequency {
  DAILY = 'daily',
  WEEKLY = 'weekly',
}

export enum MealType {
  BREAKFAST = 'breakfast',
  LUNCH = 'lunch',
  DINNER = 'dinner',
  SNACK = 'snack',
}

export enum EntityType {
  NOTE = 'note',
  DREAM = 'dream',
  HABIT_LOG = 'habit_log',
  MEAL_ENTRY = 'meal_entry',
  EVENT = 'event',
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
}

// Values mirror the Prisma enum verbatim (upper-case, unlike the enums above)
// — the API returns the stored value as-is, no mapping layer. Decides which
// WorkoutSet metrics are meaningful (apps/api/src/lib/workout-set-rules.ts).
export enum ExerciseTrackingType {
  WEIGHT_REPS = 'WEIGHT_REPS',
  BODYWEIGHT_REPS = 'BODYWEIGHT_REPS',
  DURATION = 'DURATION',
  DISTANCE = 'DISTANCE',
}
