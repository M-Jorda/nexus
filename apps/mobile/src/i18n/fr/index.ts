import { common } from './common';
import { journal } from './journal';
import { coach } from './coach';
import { dictee } from './dictee';
import { calendrier } from './calendrier';
import { memoire } from './memoire';
import { savoir } from './savoir';
import { notes } from './notes';
import { cap } from './cap';
import { assistant } from './assistant';
import { sport } from './sport';
import { accueil } from './accueil';
import { socle } from './socle';
import { energie } from './energie';
import { poids } from './poids';
import { repas } from './repas';
import { voyageur } from './voyageur';

// French gives the shape of every language (Strings): en and es must match it.
// One file per feature, so a feature's texts move with it.
export const fr = {
  common,
  repas,
  poids,
  energie,
  socle,
  accueil,
  sport,
  assistant,
  cap,
  notes,
  savoir,
  memoire,
  calendrier,
  dictee,
  coach,
  journal,
  voyageur,
};

export type Strings = typeof fr;
