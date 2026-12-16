-- AlterTable
ALTER TABLE "Habit" ADD COLUMN     "minimal" TEXT;

-- AlterTable
ALTER TABLE "Card" ADD COLUMN     "habitId" TEXT;

-- CreateTable
CREATE TABLE "PendingLearning" (
    "noteId" TEXT NOT NULL,
    "habitId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingLearning_pkey" PRIMARY KEY ("noteId")
);

-- CreateIndex
CREATE INDEX "Card_habitId_idx" ON "Card"("habitId");

-- AddForeignKey
ALTER TABLE "Card" ADD CONSTRAINT "Card_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingLearning" ADD CONSTRAINT "PendingLearning_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingLearning" ADD CONSTRAINT "PendingLearning_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

