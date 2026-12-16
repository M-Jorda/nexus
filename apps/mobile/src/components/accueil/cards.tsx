import type { ComponentType } from 'react';
import { CalendarCard } from './CalendarCard';
import { CaloriesTile } from './CaloriesTile';
import { CoachTile } from './CoachTile';
import { DigestTile } from './DigestTile';
import { EnergieTile } from './EnergieTile';
import { MontreTile } from './MontreTile';
import { PoidsTile } from './PoidsTile';
import { ReviewTile } from './ReviewTile';
import { SeancesTile } from './SeancesTile';
import { StepsTile } from './StepsTile';
import { TodayTile } from './TodayTile';
import { FeuSummaryTile, TerreSummaryTile } from './VoiesSummary';
import { LessonTile } from './LessonTile';
import { VoyageurTile } from './VoyageurTile';
import { CardBoundary } from '../ui/ScreenError';
import { EDITION, isOn, type FeatureId } from '../../features';
import { L } from '../../i18n';

export interface AccueilCard {
  id: string;
  // The feature that brings it (null: the core's).
  feature: FeatureId | null;
  // Shown in the layout editor (read in the language in use).
  readonly name: string;
  // Two half cards in a row share it.
  half: boolean;
  Component: ComponentType;
}

// Mel, 2026-10-05 — a card that throws shows a small notice; the Accueil and
// the other cards go on.
function guarded(Card: ComponentType): ComponentType {
  const Guarded = () => (
    <CardBoundary>
      <Card />
    </CardBoundary>
  );
  Guarded.displayName = `Guarded(${Card.displayName ?? Card.name})`;
  return Guarded;
}

// Mel, 2026-09-27 — every card the Accueil can show, in the default order
// (the previous fixed layout). A new card is one more line here.
const CARDS: AccueilCard[] = [
  // Mel, 2026-11-12 — « 1a »: the dev digest at the top, whatever else is on.
  // A new id (was `digest`, at the bottom or hidden): it arrives at the top
  // once (ACCUEIL_TOP_CARDS), then stays wherever Mel moves it.
  {
    id: 'veille',
    feature: null,
    get name() {
      return L().accueil.cards.digest;
    },
    half: false,
    Component: DigestTile,
  },
  {
    id: 'today',
    feature: null,
    get name() {
      return L().accueil.cards.today;
    },
    half: false,
    Component: TodayTile,
  },
  {
    id: 'calendar',
    feature: 'calendrier',
    get name() {
      return L().accueil.cards.calendar;
    },
    half: false,
    Component: CalendarCard,
  },
  {
    id: 'terre',
    feature: 'cap',
    get name() {
      return L().accueil.cards.terre;
    },
    half: true,
    Component: TerreSummaryTile,
  },
  {
    id: 'feu',
    feature: 'cap',
    get name() {
      return L().accueil.cards.feu;
    },
    half: true,
    Component: FeuSummaryTile,
  },
  {
    id: 'coach',
    feature: 'coach',
    get name() {
      return L().accueil.cards.coach;
    },
    half: false,
    Component: CoachTile,
  },
  {
    id: 'review',
    feature: 'memoire',
    get name() {
      return L().accueil.cards.review;
    },
    half: false,
    Component: ReviewTile,
  },
  {
    id: 'calories',
    feature: 'repas',
    get name() {
      return L().accueil.cards.calories;
    },
    half: false,
    Component: CaloriesTile,
  },
  {
    id: 'poids',
    feature: 'poids',
    get name() {
      return L().accueil.cards.poids;
    },
    half: true,
    Component: PoidsTile,
  },
  {
    id: 'seances',
    feature: 'sport',
    get name() {
      return L().accueil.cards.seances;
    },
    half: true,
    Component: SeancesTile,
  },
  {
    id: 'steps',
    feature: 'energie',
    get name() {
      return L().accueil.cards.steps;
    },
    half: false,
    Component: StepsTile,
  },
  {
    id: 'montre',
    feature: 'energie',
    get name() {
      return L().accueil.cards.montre;
    },
    half: false,
    Component: MontreTile,
  },
  // Mel, 2026-09-28 — the evening tech lesson (shows up by itself: new card).
  {
    id: 'lesson',
    feature: 'savoir',
    get name() {
      return L().accueil.cards.lesson;
    },
    half: false,
    Component: LessonTile,
  },
  // Mel, 2026-10-04 — the day's felt energy (forecast, evening rating).
  {
    id: 'energie',
    feature: 'energie',
    get name() {
      return L().accueil.cards.energie;
    },
    half: false,
    Component: EnergieTile,
  },
  // Story 31.1 — the traveller: level, title, today's XP.
  {
    id: 'voyageur',
    feature: 'cap',
    get name() {
      return L().accueil.cards.voyageur;
    },
    half: false,
    Component: VoyageurTile,
  },
];

// The name stays a getter: read in the language in use, not the one at launch.
export const ACCUEIL_CARDS: AccueilCard[] = CARDS.map((card) => ({
  id: card.id,
  feature: card.feature,
  half: card.half,
  get name() {
    return card.name;
  },
  Component: guarded(card.Component),
}));

// Every card, on or off: the saved layout is checked against all of them, so
// a card of a feature switched off keeps its place for when it comes back.
export const ACCUEIL_CARD_IDS = ACCUEIL_CARDS.map((card) => card.id);

// Mel, 2026-11-02 — what shows at first (and once, for a layout from before
// `today`); the others stay in the long press's list. NEXUS Alpha: the day,
// the calories and the energy.
export const ACCUEIL_DEFAULT_CARDS = (
  EDITION === 'alpha' ? ['today', 'calories', 'energie'] : ['veille', 'today', 'voyageur', 'coach', 'calendar']
).filter((id) => ACCUEIL_CARDS.some((card) => card.id === id && (card.feature === null || isOn(card.feature))));

// New cards that arrive at the top of a layout made before them.
export const ACCUEIL_TOP_CARDS = ['veille'];

// A card that can show: its feature is on.
export function accueilCard(id: string): AccueilCard | undefined {
  return ACCUEIL_CARDS.find((card) => card.id === id && (card.feature === null || isOn(card.feature)));
}

// The cards that can show, in the default order.
export function availableCards(): AccueilCard[] {
  return ACCUEIL_CARDS.filter((card) => card.feature === null || isOn(card.feature));
}
