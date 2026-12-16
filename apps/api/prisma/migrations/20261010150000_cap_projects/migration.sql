-- Mel, 2026-10-10: Cap — a project's why and reward, its steps' order, a
-- socle done N times a week.
ALTER TABLE "Battle" ADD COLUMN "why" TEXT;
ALTER TABLE "Battle" ADD COLUMN "reward" TEXT;
ALTER TABLE "Task" ADD COLUMN "position" INTEGER;
ALTER TABLE "Habit" ADD COLUMN "timesPerWeek" INTEGER;
