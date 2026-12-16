// Mel, 2026-10-11 — « dans l'onglet poids, je ne peux pas bouger les cartes ;
// j'aimerais aussi pouvoir les rétracter »: the Poids blocks in Mel's order,
// each folded or not (ArrangeableStack, storage « sante.poids »).
// Their names: L().poids.blocks[id] (in the language in use).
export const POIDS_BLOCKS = [
  { id: 'goal' },
  { id: 'chart' },
  { id: 'weighin' },
  { id: 'energy' },
  // Mel, 2026-11-03: the Renpho scale.
  { id: 'composition' },
  { id: 'averages' },
  { id: 'history' },
] as const;

export type PoidsBlock = (typeof POIDS_BLOCKS)[number]['id'];
