import type { XpSummary } from '@nexus/types';
import { L } from '../i18n';

// The title in the language in use (the rules' own table is French).
export function travellerTitle(summary: Pick<XpSummary, 'dominant'>): string {
  const titles = L().voyageur.titles;
  return summary.dominant ? titles[summary.dominant] : titles.neutral;
}
