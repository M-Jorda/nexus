-- CreateTable
CREATE TABLE "ExercisePhoto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExercisePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExercisePhoto_exerciseId_key" ON "ExercisePhoto"("exerciseId");

-- CreateIndex
CREATE INDEX "ExercisePhoto_userId_idx" ON "ExercisePhoto"("userId");

-- AddForeignKey
ALTER TABLE "ExercisePhoto" ADD CONSTRAINT "ExercisePhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExercisePhoto" ADD CONSTRAINT "ExercisePhoto_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

