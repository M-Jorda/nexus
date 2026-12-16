import * as trainingRepo from '../offline/training-repo';

// Mel, 2026-11-04 — Sport's facts of the day, for the evening's examen (its
// questions, the coach's follow-up). For the AI: in French.
export async function sportDayFacts(today: string): Promise<string[]> {
  const workouts = await trainingRepo.listWorkouts().catch(() => []);
  return workouts
    .filter((item) => item.date === today && item.endedAt)
    .map((workout) => {
      const sets = workout.exercises.reduce(
        (sum, entry) => sum + entry.sets.filter((set) => set.completedAt).length,
        0,
      );
      return `Séance « ${workout.name} » : ${sets} séries${workout.perceivedEffort ? `, effort ${workout.perceivedEffort}/10` : ''}`;
    });
}

// The days with a session done (for energy's links).
export async function sessionDays(): Promise<Set<string>> {
  const workouts = await trainingRepo.listWorkouts().catch(() => []);
  return new Set(workouts.filter((workout) => workout.endedAt).map((workout) => workout.date));
}
