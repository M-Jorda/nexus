// Mel, 2026-09-27 — the Accueil cards Mel chose, in her order. Pure helpers
// (no React) behind the Accueil screen and its edit mode.

export interface AccueilLayout {
  // The cards shown, top to bottom.
  cards: string[];
  // Every card id this layout has seen: a card added to the app later (not
  // in `known`) shows up by itself instead of staying hidden.
  known: string[];
}

// The stored layout against today's registry: ids no longer in the app are
// dropped, new ones appended.
// `defaults`: what shows without a layout; `reset`, a card a layout must know,
// else it is from before the reduced screen and starts over from the defaults.
// `top`: new cards that arrive at the top instead of the bottom (Mel,
// 2026-11-12 — the dev digest « toujours visible et placée en haut »).
export function resolveLayout(
  stored: AccueilLayout | null,
  registry: string[],
  defaults: readonly string[] = registry,
  reset?: string,
  top: readonly string[] = [],
): AccueilLayout {
  if (!stored || (reset && !stored.known.includes(reset))) return { cards: [...defaults], known: [...registry] };
  const cards = stored.cards.filter((id) => registry.includes(id));
  const added = registry.filter((id) => !stored.known.includes(id) && !cards.includes(id));
  return {
    cards: [...added.filter((id) => top.includes(id)), ...cards, ...added.filter((id) => !top.includes(id))],
    known: [...registry],
  };
}

export function parseLayout(text: string | null): AccueilLayout | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<AccueilLayout>;
    const strings = (list: unknown) => Array.isArray(list) && list.every((id) => typeof id === 'string');
    return strings(value.cards) && strings(value.known) ? { cards: value.cards!, known: value.known! } : null;
  } catch {
    return null;
  }
}

// Two half-width cards in a row share it; a lone one takes the whole row.
export function toRows(cards: string[], isHalf: (id: string) => boolean): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < cards.length; i += 1) {
    const id = cards[i]!;
    const next = cards[i + 1];
    if (isHalf(id) && next !== undefined && isHalf(next)) {
      rows.push([id, next]);
      i += 1;
    } else {
      rows.push([id]);
    }
  }
  return rows;
}
