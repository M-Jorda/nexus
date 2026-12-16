-- AlterTable
ALTER TABLE "Habit" ADD COLUMN     "autoRule" TEXT,
ADD COLUMN     "socle" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ExamenLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "noteId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamenLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExamenLog_userId_date_key" ON "ExamenLog"("userId", "date");

-- AddForeignKey
ALTER TABLE "ExamenLog" ADD CONSTRAINT "ExamenLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

