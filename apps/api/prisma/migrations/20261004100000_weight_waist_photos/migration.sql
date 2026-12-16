-- AlterTable
ALTER TABLE "WeightLog" ADD COLUMN     "waistCm" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "WeightPhoto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "weightLogId" TEXT,
    "fileName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeightPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WeightPhoto_userId_date_idx" ON "WeightPhoto"("userId", "date");

-- AddForeignKey
ALTER TABLE "WeightPhoto" ADD CONSTRAINT "WeightPhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
