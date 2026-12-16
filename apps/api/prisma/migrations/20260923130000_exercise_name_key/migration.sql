-- DropIndex
DROP INDEX "Exercise_userId_name_key";

-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN     "nameKey" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Exercise_userId_nameKey_key" ON "Exercise"("userId", "nameKey");

