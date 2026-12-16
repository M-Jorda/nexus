-- CreateTable
CREATE TABLE "TrainingTombstone" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingTombstone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrainingTombstone_userId_idx" ON "TrainingTombstone"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingTombstone_entityType_entityId_key" ON "TrainingTombstone"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "TrainingTombstone" ADD CONSTRAINT "TrainingTombstone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

