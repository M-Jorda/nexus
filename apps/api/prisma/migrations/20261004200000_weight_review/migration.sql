-- CreateTable
CREATE TABLE "WeightReview" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekEnd" DATE NOT NULL,
    "analysis" JSONB NOT NULL,
    "summary" TEXT NOT NULL,
    "decision" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeightReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WeightReview_userId_weekEnd_key" ON "WeightReview"("userId", "weekEnd");

-- AddForeignKey
ALTER TABLE "WeightReview" ADD CONSTRAINT "WeightReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
