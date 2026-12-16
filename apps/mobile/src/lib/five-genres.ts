// Mel, 2026-11-02 — five genres instead of ten that overlap (Achats tech /
// Achats et technologie…): one tap merges the old ones, once (genres renamed
// or created by hand since are not touched). Pure: the plan only.

export const FIVE_GENRES = [
  {
    name: 'Vie perso',
    from: ['vie personnelle', 'loisirs créatifs'],
    description: 'Réflexions, ressentis, habitudes, usage du temps, loisirs et créations faites main.',
  },
  {
    name: 'Vie sociale',
    from: ['vie sociale'],
    description: 'Rencontres, événements, mariages, expositions et sorties avec les proches et amis.',
  },
  {
    name: 'Cuisine & courses',
    from: ['cuisine et courses'],
    description: 'Recettes, idées de repas, apéros à thème et listes de courses.',
  },
  {
    name: 'Projets & dev',
    from: ["développement d'app", 'développement d’app', 'travail freelance'],
    description: 'NEXUS et ses idées, autres projets, missions et propositions pour des clients.',
  },
  {
    name: 'Admin & achats',
    from: ['administratif', 'documents administratifs', 'achats et technologie', 'achats tech'],
    description: 'Papiers, démarches et certificats ; comparatifs, prix et idées d’achats.',
  },
] as const;

const OLD_NAMES = new Set<string>(
  FIVE_GENRES.flatMap((target) => target.from).filter(
    (name) => !FIVE_GENRES.some((target) => target.name.toLocaleLowerCase('fr') === name),
  ),
);
const key = (name: string) => name.trim().toLocaleLowerCase('fr');

// Still an old genre to fold.
export function hasOldGenres(genres: ReadonlyArray<{ name: string }>): boolean {
  return genres.some((genre) => OLD_NAMES.has(key(genre.name)));
}

export interface GenreStep {
  keep: string;
  name: string;
  description: string;
  merge: string[];
}

// For each target met among the genres: the first one kept and renamed, the
// others merged into it.
export function genrePlan(genres: ReadonlyArray<{ id: string; name: string }>): GenreStep[] {
  const steps: GenreStep[] = [];
  for (const target of FIVE_GENRES) {
    const names: readonly string[] = target.from;
    const found = genres.filter((genre) => names.includes(key(genre.name)) || key(genre.name) === key(target.name));
    const [first, ...others] = found;
    if (first) {
      steps.push({
        keep: first.id,
        name: target.name,
        description: target.description,
        merge: others.map((genre) => genre.id),
      });
    }
  }
  return steps;
}
