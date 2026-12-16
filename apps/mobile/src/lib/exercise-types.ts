import { ExerciseTrackingType } from '@nexus/types';
import { L } from '../i18n';

// Tracking types as Mel reads them, with the default rest a new exercise of
// that type gets (Epic 12: 90 s; none for cardio). Shared by the session's
// exercise picker and the catalog sheet (Sport → Progression).
// The label is read when shown, in the language in use.
const choice = (type: ExerciseTrackingType, restSeconds: number | null) => ({
  type,
  restSeconds,
  get label(): string {
    return L().sport.tracking[type];
  },
});

export const TRACKING_CHOICES: ReadonlyArray<{
  type: ExerciseTrackingType;
  readonly label: string;
  restSeconds: number | null;
}> = [
  choice(ExerciseTrackingType.WEIGHT_REPS, 90),
  choice(ExerciseTrackingType.BODYWEIGHT_REPS, 90),
  choice(ExerciseTrackingType.DURATION, 60),
  choice(ExerciseTrackingType.DISTANCE, null),
];

export function trackingLabel(type: ExerciseTrackingType): string {
  return TRACKING_CHOICES.find((choice) => choice.type === type)?.label ?? type;
}
