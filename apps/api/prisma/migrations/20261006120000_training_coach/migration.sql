-- Mel, 2026-10-06: the muscles an exercise works, the AI coach's advice on it,
-- and its reading of a finished session.
ALTER TABLE "Exercise" ADD COLUMN "muscles" JSONB;
ALTER TABLE "Exercise" ADD COLUMN "coach" JSONB;
ALTER TABLE "WorkoutLog" ADD COLUMN "coachReview" JSONB;
