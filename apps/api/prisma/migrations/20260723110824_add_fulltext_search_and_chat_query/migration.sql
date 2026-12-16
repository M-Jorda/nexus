-- AlterTable
-- Generated column (STORED — computed once at write time, not on every
-- read) rather than a plain column search-service.ts would have to keep in
-- sync by hand on every create/update. 'french' matches this app's primary
-- content language (all UI strings are French); ranking on English/other-
-- language entries is a known, accepted imprecision, not a bug to chase.
ALTER TABLE "Dream" ADD COLUMN "searchVector" tsvector
  GENERATED ALWAYS AS (to_tsvector('french', coalesce("title", '') || ' ' || "narrative")) STORED;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN "searchVector" tsvector
  GENERATED ALWAYS AS (to_tsvector('french', "content")) STORED;

-- CreateIndex
CREATE INDEX "Note_searchVector_idx" ON "Note" USING GIN ("searchVector");

-- CreateIndex
CREATE INDEX "Dream_searchVector_idx" ON "Dream" USING GIN ("searchVector");

-- CreateTable
CREATE TABLE "ChatQuery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "sources" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatQuery_userId_createdAt_idx" ON "ChatQuery"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ChatQuery" ADD CONSTRAINT "ChatQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
