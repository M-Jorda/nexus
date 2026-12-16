-- Mel, 2026-10-06 — supersets: grouped entries and their own rest.
ALTER TABLE "WorkoutExercise" ADD COLUMN "supersetId" TEXT;
ALTER TABLE "WorkoutExercise" ADD COLUMN "restSeconds" INTEGER;
