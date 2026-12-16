-- CreateTable
CREATE TABLE "TechLesson" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "content" JSONB NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechLesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechConceptProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'learning',
    "level" INTEGER NOT NULL DEFAULT 1,
    "nextReviewAt" DATE,
    "passes" INTEGER NOT NULL DEFAULT 0,
    "fails" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TechConceptProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechQuiz" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'weekly',
    "periodStart" DATE NOT NULL,
    "questions" JSONB NOT NULL,
    "answers" JSONB,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TechQuiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TechTerm" (
    "key" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "fr" TEXT NOT NULL,
    "es" TEXT NOT NULL,
    "definitionEn" TEXT NOT NULL,
    "definitionFr" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TechTerm_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "TechLesson_userId_conceptId_idx" ON "TechLesson"("userId", "conceptId");

-- CreateIndex
CREATE UNIQUE INDEX "TechLesson_userId_date_key" ON "TechLesson"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "TechConceptProgress_userId_conceptId_key" ON "TechConceptProgress"("userId", "conceptId");

-- CreateIndex
CREATE UNIQUE INDEX "TechQuiz_userId_kind_periodStart_key" ON "TechQuiz"("userId", "kind", "periodStart");

-- AddForeignKey
ALTER TABLE "TechLesson" ADD CONSTRAINT "TechLesson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechConceptProgress" ADD CONSTRAINT "TechConceptProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TechQuiz" ADD CONSTRAINT "TechQuiz_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

