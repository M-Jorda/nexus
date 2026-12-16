-- AlterTable
ALTER TABLE "Card" ADD COLUMN     "personId" TEXT,
ADD COLUMN     "source" TEXT;

-- CreateIndex
CREATE INDEX "Card_personId_idx" ON "Card"("personId");

-- AddForeignKey
ALTER TABLE "Card" ADD CONSTRAINT "Card_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

