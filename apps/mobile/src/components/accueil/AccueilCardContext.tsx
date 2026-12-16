import { createContext, useContext } from 'react';

// Mel, 2026-09-27 — a long press on an Accueil card opens the layout editor.
// The card's own pressable takes it (Tile, CalendarCard), so releasing never
// also opens the card.
export const AccueilCardContext = createContext<{ onLongPress?: () => void }>({});

export function useAccueilCard() {
  return useContext(AccueilCardContext);
}
