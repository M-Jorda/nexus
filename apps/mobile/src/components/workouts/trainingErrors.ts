import { DuplicateExerciseError, InvalidTrainingInputError, MissingSetMetricError } from '../../offline/training-repo';
import { L } from '../../i18n';

// EXPERIENCE.md Voice and Tone — training microcopy for the repository's
// input errors, shown inline under the field (never a blocking modal).
export function trainingErrorMessage(err: unknown): string {
  if (err instanceof MissingSetMetricError) {
    if (err.metric === 'value') {
      return L().sport.errors.oneValue;
    }
    if (err.metric === 'reps') {
      return L().sport.errors.reps;
    }
    if (err.metric === 'durationSec') {
      return L().sport.errors.duration;
    }
    return L().sport.errors.distance;
  }
  if (err instanceof InvalidTrainingInputError) {
    if (err.field === 'name') {
      return L().sport.errors.name;
    }
    if (err.field === 'endedAt') {
      return L().sport.errors.endAfterStart;
    }
    return err.field === 'date' ? L().sport.errors.date : L().sport.errors.value;
  }
  if (err instanceof DuplicateExerciseError) {
    return L().sport.errors.duplicate;
  }
  return L().sport.errors.unknown;
}
