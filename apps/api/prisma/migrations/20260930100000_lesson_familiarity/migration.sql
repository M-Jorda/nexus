-- Mel, 2026-09-30: the evening tag and QCM score; several lessons a day.
DROP INDEX "TechLesson_userId_date_key";
CREATE INDEX "TechLesson_userId_date_idx" ON "TechLesson"("userId", "date");
ALTER TABLE "TechLesson" ADD COLUMN "familiarity" TEXT,
ADD COLUMN "eveningRight" INTEGER,
ADD COLUMN "eveningTotal" INTEGER;
