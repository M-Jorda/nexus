import {
  ExerciseTrackingType,
  coachCandidates,
  matchExerciseName,
  preferProposals,
  parseSessionProposals,
  sectionIdOf,
  storedSection,
  type MuscleId,
  type ProposalSection,
  type ProposedExercise,
  type SessionProposals,
  type TrainingProfile,
} from '@nexus/types';
import { aiJson } from '../ai/ai-json';
import { L } from '../i18n';
import { answerIn } from '../i18n/ai-language';
import { MUSCLE_LABELS } from '../lib/muscles';
import { describeProfile } from '../lib/training-profile';
import * as trainingRepo from '../offline/training-repo';

// Story 30.3 — the coach's warm-up, skill work and stretches for one session.
// Only what it needs leaves the phone: the session's exercises and their
// muscles, the objectives and the training profile (pains and equipment in it).
// The names of the answer are matched here to Mel's exercises (@nexus/types).

const ITEM = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' },
    trackingType: { type: 'STRING', enum: Object.values(ExerciseTrackingType) },
    sets: { type: 'INTEGER' },
    reps: { type: 'INTEGER' },
    durationSec: { type: 'INTEGER' },
    why: { type: 'STRING' },
  },
  required: ['name', 'trackingType', 'sets', 'why'],
};
const GROUP = { type: 'ARRAY', items: ITEM };
const SCHEMA = {
  type: 'OBJECT',
  properties: { warmup: GROUP, skill: GROUP, stretch: GROUP },
  required: ['warmup', 'skill', 'stretch'],
};

const SYSTEM = `Tu es le coach sportif de l'application NEXUS. Tu tutoies, concret et bref.
Tu proposes de quoi préparer et compléter une séance : réaliste et sûr, matériel et lieu respectés à la lettre (jamais un exercice qui demande un matériel absent), douleurs et limites signalées prises au sérieux (rien qui les aggrave ; au besoin une variante qui les ménage). Aucun accord masculin ou féminin qui se rapporte à la personne. Tu n'es pas médecin : pas de diagnostic ni de traitement.`;

const SECTION_WORDS: Record<string, string> = { warmup: 'échauffement', skill: 'skill', stretch: 'étirements' };

const names = (muscles: MuscleId[] | undefined) => muscles?.map((muscle) => MUSCLE_LABELS[muscle]).join(', ') || '—';

export async function proposeForSession(
  workoutId: string,
  profile: TrainingProfile | null | undefined,
): Promise<SessionProposals> {
  const workout = await trainingRepo.getWorkoutTree(workoutId);
  if (!workout) throw new Error(L().sport.planner.notFound);
  const session = workout.exercises.map((entry) => {
    const part = SECTION_WORDS[sectionIdOf(entry)] ?? 'séance';
    return `${entry.exercise.name} (${part}) | principaux : ${names(entry.exercise.muscles?.primary)} | secondaires : ${names(entry.exercise.muscles?.secondary)}`;
  });
  const objectives = (profile?.objectives ?? []).map(
    (objective) =>
      `${objective.name} (${objective.kind === 'skill' ? 'figure' : 'mobilité'}) | aujourd'hui : ${objective.today ?? 'non précisé'} | but : ${objective.target ?? 'non précisé'}`,
  );
  // Mel's settings are for the coach: his favourites first, nothing that needs
  // equipment he did not declare (only when he declared some).
  const known = await trainingRepo.listExercises({ includeArchived: false });
  const available = profile?.equipment;
  const candidates = coachCandidates(known, available);
  const favourites = candidates.filter((exercise) => exercise.settings?.favourite).map((exercise) => exercise.name);
  const excluded = known.filter((exercise) => !candidates.includes(exercise)).map((exercise) => exercise.name);
  const { value } = await aiJson(
    `Profil sportif :
${describeProfile(profile)}

Ce que la personne veut réussir (nom | où elle en est | but) :
${objectives.join('\n') || 'rien de noté'}

La séance (exercice (partie) | muscles) :
${session.join('\n') || 'aucun exercice pour l’instant'}

Exercices favoris de la personne (à privilégier quand ils conviennent, avec exactement ce nom) :
${favourites.join(', ') || 'aucun'}
Exercices qui demandent un matériel que la personne n'a pas (à ne jamais proposer) :
${excluded.join(', ') || 'aucun'}

Propose trois listes, sans répéter ce que la séance a déjà dans la même partie :
- "warmup" : l'échauffement, adapté au travail de cette séance et aux objectifs (3 à 6 éléments) ;
- "skill" : la progression des figures visées, à l'étape qui suit ce que la personne sait faire aujourd'hui (1 à 3 éléments ; liste vide sans objectif de figure) ;
- "stretch" : les étirements des muscles travaillés et ceux qui servent les objectifs de mobilité (3 à 6 éléments).

Pour chaque élément : "name" (le nom courant de l'exercice ; exactement celui de la séance si c'est le même), "trackingType" (DURATION pour un maintien ou une durée, BODYWEIGHT_REPS pour des répétitions, WEIGHT_REPS avec une charge), "sets", "reps" (0 pour une durée), "durationSec" (0 pour des répétitions ; pour "skill", toujours le temps de travail), "why" (une phrase courte).

${answerIn()}`,
    SYSTEM,
    SCHEMA,
  );
  const exercises = await trainingRepo.listExercises({ includeArchived: true });
  const parsed = parseSessionProposals(
    value,
    exercises,
    workout.exercises.map((entry) => ({ exerciseId: entry.exercise.id, section: entry.section ?? null })),
  );
  if (!parsed) throw new Error(L().sport.proposals.nothing);
  const proposals = { ...parsed };
  for (const section of Object.keys(proposals) as ProposalSection[]) {
    proposals[section] = preferProposals(proposals[section], exercises, available);
  }
  if (!Object.values(proposals).some((list) => list.length > 0)) throw new Error(L().sport.proposals.nothing);
  return proposals;
}

// One group Mel accepted, into its section, its sets laid out (not checked). An
// exercise is created only when none has the name (an archived one comes back);
// its muscles are looked for like any other's.
export async function acceptProposals(
  workoutId: string,
  section: ProposalSection,
  items: ProposedExercise[],
): Promise<void> {
  const workout = await trainingRepo.getWorkoutTree(workoutId);
  if (!workout) throw new Error(L().sport.planner.notFound);
  const exercises = await trainingRepo.listExercises({ includeArchived: true });
  const present = new Set(
    workout.exercises.filter((entry) => sectionIdOf(entry) === section).map((entry) => entry.exercise.id),
  );
  for (const item of items) {
    // Looked for again: another group may have created it meanwhile.
    const existing = exercises.find((exercise) => exercise.id === item.exerciseId);
    const same = existing ?? matchExerciseName(item.name, exercises);
    if (same?.archived) await trainingRepo.updateExercise(same.id, { archived: false });
    const exerciseId =
      same?.id ?? (await trainingRepo.createExercise({ name: item.name, trackingType: item.trackingType }));
    if (present.has(exerciseId)) continue;
    present.add(exerciseId);
    const entryId = await trainingRepo.addExercise(workoutId, exerciseId, storedSection(section));
    for (let i = 0; i < item.sets; i += 1) {
      await trainingRepo.upsertSet({ workoutExerciseId: entryId }, { reps: item.reps, durationSec: item.durationSec });
    }
  }
}
