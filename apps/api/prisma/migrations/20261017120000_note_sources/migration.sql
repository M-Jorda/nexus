-- Mel, 2026-10-17: a note the AI wrote from Mel's notes (a fiche) — the notes it sums up.
ALTER TABLE "Note" ADD COLUMN "sourceIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
