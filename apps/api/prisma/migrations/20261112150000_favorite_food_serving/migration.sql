-- Mel, 2026-11-12: a favorite product's own serving (« barre », 21.5 g).
ALTER TABLE "FavoriteFood" ADD COLUMN "servingLabel" TEXT;
ALTER TABLE "FavoriteFood" ADD COLUMN "servingGrams" DOUBLE PRECISION;
