import type { GenreColor } from '@nexus/types';
import { L } from '../i18n';
import { liveLabels } from '../i18n/labels';

// Mel, 2026-10-05 — Esprit's genre colours: darker on the light theme, brighter
// on the dark one, so a genre reads the same in both. A genre's name is
// always written beside its colour (never the colour alone).
const LIGHT: Record<GenreColor, string> = {
  amber: '#A9690F',
  teal: '#23716F',
  violet: '#6941B8',
  rose: '#AE2F72',
  sky: '#2563A6',
  lime: '#527318',
  coral: '#B4501C',
  slate: '#4C566A',
};

const DARK: Record<GenreColor, string> = {
  amber: '#F2C14E',
  teal: '#4FD1C5',
  violet: '#B794F4',
  rose: '#F38BB8',
  sky: '#6DB3F2',
  lime: '#A6D65E',
  coral: '#F6935A',
  slate: '#A9B4C6',
};

export const COLOR_NAMES = liveLabels<GenreColor>(
  ['amber', 'teal', 'violet', 'rose', 'sky', 'lime', 'coral', 'slate'],
  (color) => L().notes.genres.colors[color],
);

export function genreColor(color: GenreColor, scheme: 'light' | 'dark'): string {
  return (scheme === 'dark' ? DARK : LIGHT)[color];
}
