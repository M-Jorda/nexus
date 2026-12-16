-- CreateTable
CREATE TABLE "NoteGenre" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NoteGenre_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Note" ADD COLUMN "genreId" TEXT,
ADD COLUMN "importance" TEXT,
ADD COLUMN "classifiedAt" TIMESTAMP(3),
ADD COLUMN "genreProposal" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "NoteGenre_userId_name_key" ON "NoteGenre"("userId", "name");

-- AddForeignKey
ALTER TABLE "NoteGenre" ADD CONSTRAINT "NoteGenre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_genreId_fkey" FOREIGN KEY ("genreId") REFERENCES "NoteGenre"("id") ON DELETE SET NULL ON UPDATE CASCADE;
