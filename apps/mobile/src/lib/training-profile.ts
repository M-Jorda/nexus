import type { TrainingProfile } from '@nexus/types';
import { L } from '../i18n';

// Mel, 2026-10-06 — the training questionnaire's words. Mel, 2026-11-04: in
// French for the AI (describeProfile); on screen, the language in use
// (L().sport.profile).

const GOAL_LABELS: Record<TrainingProfile['goals'][number], string> = {
  strength: 'Force',
  muscle: 'Prise de muscle',
  endurance: 'Endurance',
  fat_loss: 'Perte de gras',
  mobility: 'Mobilité, souplesse',
  skills: 'Figures au poids du corps',
  health: 'Santé, forme générale',
};

const LEVEL_LABELS: Record<TrainingProfile['level'], string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
};

const EQUIPMENT_LABELS: Record<TrainingProfile['equipment'][number], string> = {
  bodyweight: 'Poids du corps',
  pullup_bar: 'Barre de traction',
  dip_bars: 'Barres parallèles',
  rings: 'Anneaux',
  bands: 'Élastiques',
  dumbbells: 'Haltères',
  kettlebell: 'Kettlebell',
  barbell: 'Barre et disques',
  bench: 'Banc',
  machines: 'Machines',
  cables: 'Poulies',
};

const PLACE_LABELS: Record<TrainingProfile['place'], string> = {
  home: 'Maison',
  gym: 'Salle',
  outdoor: 'Dehors',
  mixed: 'Un peu de tout',
};

// The profile in a few lines, for the AI.
export function describeProfile(profile: TrainingProfile | null | undefined): string {
  if (!profile) return 'Profil sportif non rempli : séance générale, poids du corps et haltères, 45 min.';
  return [
    `Objectifs : ${profile.goals.map((goal) => GOAL_LABELS[goal]).join(', ')}.`,
    `Niveau : ${LEVEL_LABELS[profile.level]}.`,
    `Matériel : ${profile.equipment.map((item) => EQUIPMENT_LABELS[item]).join(', ') || 'aucun'}.`,
    `Lieu : ${PLACE_LABELS[profile.place]}.`,
    `Temps : ${profile.minutes} min par séance, ${profile.perWeek} séances par semaine.`,
    profile.notes ? `À savoir : ${profile.notes}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

// One line, for the links to the profile (« Prise de muscle · 3×/sem · 45 min »).
export function shortProfile(profile: TrainingProfile | null | undefined): string | null {
  if (!profile) return null;
  return [
    profile.goals.map((goal) => L().sport.profile.goals[goal]).join(', '),
    L().sport.profile.perWeek(profile.perWeek),
    `${profile.minutes} min`,
  ]
    .filter(Boolean)
    .join(' · ');
}
