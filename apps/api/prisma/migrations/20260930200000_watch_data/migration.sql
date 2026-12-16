-- AlterTable
ALTER TABLE "DailyActivity" ADD COLUMN     "awakeMinutes" INTEGER,
ADD COLUMN     "deepSleepMinutes" INTEGER,
ADD COLUMN     "distanceM" DOUBLE PRECISION,
ADD COLUMN     "elevationM" DOUBLE PRECISION,
ADD COLUMN     "lightSleepMinutes" INTEGER,
ADD COLUMN     "remSleepMinutes" INTEGER,
ADD COLUMN     "spo2Avg" DOUBLE PRECISION,
ADD COLUMN     "spo2Min" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "WatchSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "exerciseType" INTEGER NOT NULL,
    "title" TEXT,
    "source" TEXT,
    "avgHeartRate" INTEGER,
    "maxHeartRate" INTEGER,
    "distanceM" DOUBLE PRECISION,
    "elevationM" DOUBLE PRECISION,
    "activeKcal" DOUBLE PRECISION,
    "steps" INTEGER,
    "linkedWorkoutId" TEXT,
    "route" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WatchSession_userId_date_idx" ON "WatchSession"("userId", "date");

-- AddForeignKey
ALTER TABLE "WatchSession" ADD CONSTRAINT "WatchSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

