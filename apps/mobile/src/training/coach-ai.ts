import {
  coachCandidates,
  movementChangedOn,
  EXERCISE_COACH_KINDS,
  ExerciseTrackingType,
  excludedFromProgress,
  MUSCLE_IDS,
  MUSCLES_REV,
  inDeficit,
  promptName,
  type Exercise,
  type ExerciseCoach,
  type MuscleId,
  type WorkoutLog,
} from '@nexus/types';
import { aiJson } from '../ai/ai-json';
import { inAppLanguage } from '../i18n/ai-language';
import { myFirstName } from '../lib/user-name';
import { MUSCLE_LABELS } from '../lib/muscles';
import { formatWorkoutSet } from '../lib/training-format';
import * as trainingRepo from '../offline/training-repo';
import { CATALOG_IDS } from './exercise-catalog-ids';
import { recordIn, stallIn, victoryIn } from '../lib/exercise-insights';
import { weekBalance } from '../lib/sport-insights';
import { todayDateKey } from '../lib/format';
import * as energyRepo from '../offline/energy-repo';
import { readProfile } from '../offline/profile-store';
import { describeProfile } from '../lib/training-profile';
import { loadsOverview } from '../lib/load-overview';

// Mel, 2026-10-06 — the AI coach of the gym (Claude through the PC, else
// Gemini from the phone):
// - which muscles each exercise works (once per exercise, Mel corrects), and
//   its entry in free-exercise-db (photos and instructions, opened on demand);
// - after a session, for each exercise, a proposal only when there is a
//   reason (long sets are often deliberate), never one Mel set aside unless
//   something new justifies it; and the session's muscle balance.

const KNOWN = new Set<string>(MUSCLE_IDS);
const MUSCLE_ENUM = { type: 'STRING', enum: [...MUSCLE_IDS] };
const HISTORY_SESSIONS = 6;
const CLASSIFY_BATCH = 25;
const CATALOG = new Set(CATALOG_IDS);

function muscleList(raw: unknown): MuscleId[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((id): id is MuscleId => KNOWN.has(id as string)))] : [];
}

// ---------------------------------------------------------------- muscles

const CLASSIFY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          primary: { type: 'ARRAY', items: MUSCLE_ENUM },
          secondary: { type: 'ARRAY', items: MUSCLE_ENUM },
          // An id of the list, or "" when none fits.
          catalogId: { type: 'STRING' },
        },
        required: ['id', 'primary', 'secondary', 'catalogId'],
      },
    },
  },
  required: ['items'],
};

const inFlight = new Set<string>();

// The AI's muscles chosen with older instructions (MUSCLES_REV): asked again.
const outdated = (muscles: Exercise['muscles']) => muscles?.by === 'ai' && (muscles.rev ?? 1) < MUSCLES_REV;

// The exercises without muscles yet get the AI's (Mel's own choice is never
// overwritten), and every exercise not looked for yet its catalog entry.
// Mel, 2026-10-21: the AI's first choices listed every stabiliser (the front
// delts on a curl), so they are asked again once. Quiet on failure: tried
// again next time.
export async function classifyMuscles(exercises: Exercise[]): Promise<number> {
  const todo = exercises.filter(
    (exercise) =>
      (!exercise.muscles || exercise.muscles.catalogId === undefined || outdated(exercise.muscles)) &&
      !inFlight.has(exercise.id) &&
      exercise.trackingType !== ExerciseTrackingType.DISTANCE,
  );
  let saved = 0;
  const who = todo.length > 0 ? promptName(await myFirstName()) : '';
  for (let i = 0; i < todo.length; i += CLASSIFY_BATCH) {
    const batch = todo.slice(i, i + CLASSIFY_BATCH);
    batch.forEach((exercise) => inFlight.add(exercise.id));
    try {
      const { value } = await aiJson(
        `Exercices de musculation de ${who} (id | nom | type de suivi) :
${batch.map((exercise) => `${exercise.id} | ${exercise.name} | ${exercise.trackingType}`).join('\n')}

Pour chacun :
- les muscles principaux (1 à 3, ceux qui font le mouvement et se fatiguent le plus) et secondaires (0 à 2), uniquement parmi : ${MUSCLE_IDS.join(', ')}. Ils servent à compter les séries par muscle : un secondaire doit vraiment aider à produire le mouvement, sur toute l'amplitude. Un muscle qui ne fait que stabiliser ou tenir une position n'est PAS listé (les abdos pendant des pompes, les épaules avant pendant un curl ou une élévation latérale, les quadriceps pendant un exercice d'abdos). Exemples : curl biceps → principal biceps, secondaire avant-bras ; élévation latérale → principal deltoïdes latéraux, secondaire trapèzes ; dead bug → principal abdos, secondaire obliques ; écarté (butterfly) → principal pectoraux, secondaire deltoïdes avant. Un même muscle n'est jamais à la fois principal et secondaire. Exercice de cardio ou inconnu : listes vides ;
- "catalogId" : l'identifiant EXACT du même exercice dans la base ci-dessous (même mouvement, même matériel si possible : barre, haltères, poulie, machine), ou "" si aucun ne correspond vraiment.

Base (identifiants) : ${CATALOG_IDS.join(' ')}`,
        'Tu es un coach de musculation précis : tu connais l’anatomie des exercices, leurs noms français et anglais et leurs variantes (haltères, poulie, machine).',
        CLASSIFY_SCHEMA,
      );
      const items = ((value as { items?: unknown } | null)?.items ?? []) as Array<Record<string, unknown>>;
      for (const item of items) {
        const exercise = batch.find((candidate) => candidate.id === item.id);
        if (!exercise) continue;
        // An id outside the list counts as no match (null: not looked for again).
        const catalogId = typeof item.catalogId === 'string' && CATALOG.has(item.catalogId) ? item.catalogId : null;
        if (exercise.muscles && !outdated(exercise.muscles)) {
          // Muscles already there (Mel's, or the AI's): only the catalog entry.
          await trainingRepo.setExerciseMuscles(exercise.id, { ...exercise.muscles, catalogId });
          saved += 1;
          continue;
        }
        let primary = muscleList(item.primary);
        let secondary = muscleList(item.secondary).filter((muscle) => !primary.includes(muscle));
        if (primary.length === 0 && secondary.length === 0) {
          if (!exercise.muscles && catalogId === null) continue;
          // Asked again without an answer: the old lists stay, not asked again.
          primary = exercise.muscles?.primary ?? [];
          secondary = exercise.muscles?.secondary ?? [];
        }
        await trainingRepo.setExerciseMuscles(exercise.id, {
          primary,
          secondary,
          by: 'ai',
          // Asked again: the entry found before stays when none matches now.
          catalogId: catalogId ?? exercise.muscles?.catalogId ?? null,
          rev: MUSCLES_REV,
        });
        saved += 1;
      }
    } catch {
      // No network, or the AI failed: next time.
    } finally {
      batch.forEach((exercise) => inFlight.delete(exercise.id));
    }
  }
  return saved;
}

// Sets per muscle in a session: a working set counts 1 for a primary muscle,
// ½ for a secondary one. Computed here, not by the AI.
export function muscleVolume(workout: WorkoutLog): Map<MuscleId, number> {
  const volume = new Map<MuscleId, number>();
  for (const entry of workout.exercises) {
    const sets = entry.sets.filter((set) => set.completedAt !== null).length;
    const muscles = entry.exercise.muscles;
    // Story 30.2: warm-up, skill work and stretches are no training volume.
    if (!muscles || sets === 0 || excludedFromProgress(entry.section)) continue;
    for (const muscle of muscles.primary) volume.set(muscle, (volume.get(muscle) ?? 0) + sets);
    for (const muscle of muscles.secondary) volume.set(muscle, (volume.get(muscle) ?? 0) + sets / 2);
  }
  return volume;
}

// ---------------------------------------------------------------- review

const REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    exercises: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          exerciseId: { type: 'STRING' },
          propose: { type: 'BOOLEAN' },
          kind: { type: 'STRING', enum: [...EXERCISE_COACH_KINDS] },
          text: { type: 'STRING' },
          reason: { type: 'STRING' },
        },
        required: ['exerciseId', 'propose'],
      },
    },
    review: {
      type: 'OBJECT',
      properties: {
        summary: { type: 'STRING' },
        under: { type: 'ARRAY', items: MUSCLE_ENUM },
        over: { type: 'ARRAY', items: MUSCLE_ENUM },
        lighterWeek: { type: 'BOOLEAN' },
      },
      required: ['summary', 'under', 'over', 'lighterWeek'],
    },
  },
  required: ['exercises', 'review'],
};

// Mel, 2026-10-23 — what Mel explains about an exercise comes first; and « il
// me dit de passer au poids supérieur, or je n'ai pas plus de poids »: never a
// load Mel doesn't have.
const SYSTEM = `Tu es le coach de musculation de Mel, dans son application NEXUS. Tu écris en français, en tutoyant, court et concret.
Tu ne proposes un changement que s'il y a une vraie raison dans les chiffres. Des séries longues (12, 15, 20 répétitions ou plus) sont souvent VOULUES : endurance, congestion, échauffement, rééducation, technique. Si un exercice garde la même charge avec beaucoup de répétitions sur plusieurs séances, ou si Mel a déjà écarté une proposition, considère que c'est délibéré.
Une proposition que Mel a écartée ("écartée") ne revient JAMAIS telle quelle : seulement si un fait nouveau la justifie (RPE en baisse, répétitions en hausse nette, douleur, stagnation longue), et la raison dit ce fait nouveau.
Ce que Mel t'a expliqué sur un exercice ("Mel a expliqué") est vrai et prime sur ta lecture des chiffres : tes propositions en tiennent compte. Après un changement de mouvement (tempo, amplitude, pause, prise), moins de répétitions ou de charge est normal : ni "deload" ni baisse de charge pour cette raison, et les séances d'avant ne se comparent pas.
Ne propose JAMAIS une charge que Mel n'a pas (son matériel et ses charges max sont dans son profil ou ses explications). Au maximum de son matériel, la progression passe par : plus de répétitions, une série de plus, une descente plus lente, une pause en bas, moins de repos, ou une variante plus difficile — dis laquelle.
Une série suivie d'une variante (« Tempo 3-2-1 » : 3 s de descente, 2 s de montée, 1 s au pic ; « 1½ » : un demi-mouvement en plus à chaque répétition ; ou une autre nommée par Mel) est plus dure à répétitions égales : elle ne se compare qu'aux séries de la même variante, et passer à une variante plus dure est une progression.
N'utilise que les chiffres fournis. Le genre de Mel n'est pas précisé : aucun accord masculin ou féminin qui se rapporte à Mel.`;

function exerciseBlock(
  exercise: Exercise,
  sessions: Array<{ workoutId: string; name: string; date: string; sets: WorkoutLog['exercises'][number]['sets'] }>,
  currentId: string,
  facts: string[],
): string {
  const lines = [`### ${exercise.name} (id ${exercise.id}, ${exercise.trackingType})`, ...facts];
  if (exercise.muscles) {
    lines.push(
      `Muscles : ${exercise.muscles.primary.map((m) => MUSCLE_LABELS[m]).join(', ') || '—'} (principaux) ; ${exercise.muscles.secondary.map((m) => MUSCLE_LABELS[m]).join(', ') || '—'} (secondaires).`,
    );
  }
  // Mel, 2026-10-23 — « expliquer au coach ».
  for (const note of exercise.coachNotes ?? []) {
    lines.push(
      `Mel a expliqué (${note.at.slice(0, 10)}) : ${note.text}${note.movementChangedOn ? ` — mouvement changé depuis le ${note.movementChangedOn}.` : ''}`,
    );
  }
  const changed = movementChangedOn(exercise);
  if (exercise.coach) {
    lines.push(
      `Dernière proposition (${exercise.coach.at.slice(0, 10)}, ${exercise.coach.dismissed ? 'écartée' : 'non écartée'}) : ${exercise.coach.text} — raison : ${exercise.coach.reason}`,
    );
  }
  for (const session of sessions.slice(0, HISTORY_SESSIONS)) {
    lines.push(
      `${session.date} « ${session.name} »${session.workoutId === currentId ? ' (CETTE SÉANCE)' : ''}${changed && session.date < changed ? ' (mouvement d’avant, ne se compare pas)' : ''} : ${session.sets
        .map((set, index) => `${index + 1}. ${formatWorkoutSet(set, exercise.trackingType)}`)
        .join(' ; ')}`,
    );
  }
  return lines.join('\n');
}

const reviewing = new Set<string>();

// After a session (or later, when it couldn't run then): the AI's word on
// each exercise and on the muscle balance, saved with the session and the
// exercises (synced like them). Resolves false when it couldn't run.
export async function reviewWorkout(workoutId: string): Promise<boolean> {
  if (reviewing.has(workoutId)) return false;
  reviewing.add(workoutId);
  try {
    let workout = await trainingRepo.getWorkoutTree(workoutId);
    if (!workout || !workout.endedAt || workout.coachReview) return false;

    // The balance needs the muscles: the missing ones first.
    if (await classifyMuscles(workout.exercises.map((entry) => entry.exercise))) {
      workout = (await trainingRepo.getWorkoutTree(workoutId)) ?? workout;
    }
    const worked = workout.exercises.filter(
      (entry) => !excludedFromProgress(entry.section) && entry.sets.some((set) => set.completedAt !== null),
    );
    if (worked.length === 0) return false;

    const blocks: string[] = [];
    let records = 0;
    let stalls = 0;
    for (const entry of worked) {
      const { sessions } = await trainingRepo.exerciseHistory(entry.exercise.id);
      // Mel, 2026-10-17 — the record and the long stall, computed here.
      const record = recordIn(entry.exercise, sessions, workoutId);
      // Mel, 2026-10-21 — better than every session before, without a record.
      const victory = record ? null : victoryIn(entry.exercise, sessions, workoutId);
      const stall = stallIn(entry.exercise, sessions);
      if (record || victory) records += 1;
      if (stall) stalls += 1;
      const facts = [
        record ? `RECORD dans cette séance : ${record.text}.` : null,
        victory ? `MIEUX QU'AVANT (pas un record) : ${victory.text}.` : null,
        stall,
      ].filter((fact): fact is string => fact !== null);
      blocks.push(exerciseBlock(entry.exercise, sessions, workoutId, facts));
    }
    const volume = [...muscleVolume(workout).entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([muscle, sets]) => `${MUSCLE_LABELS[muscle]} (${muscle}) ${String(sets).replace('.', ',')}`);
    // Mel, 2026-10-06 — the balance is a week's, not one session's: the
    // other sessions of the last 7 days, by muscle.
    const weekAgo = new Date(Date.parse(`${workout.date}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
    const workouts = await trainingRepo.listWorkouts();
    // Mel, 2026-10-23 — the loads of the last 30 days, to tell one out of proportion.
    const monthAgo = new Date(Date.parse(`${workout.date}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
    const loads = loadsOverview(workouts, monthAgo);
    const week = workouts
      .filter((other) => other.id !== workoutId && other.date >= weekAgo && other.date <= workout!.date)
      .map((other) => {
        const muscles = [...muscleVolume(other).entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([muscle, sets]) => `${MUSCLE_LABELS[muscle]} ${String(sets).replace('.', ',')}`)
          .join(', ');
        const effort = other.perceivedEffort ? `, effort ${other.perceivedEffort}/10` : '';
        return `${other.date} « ${other.name} »${effort} : ${muscles || 'muscles inconnus'}`;
      });

    // Mel, 2026-10-21 — a stall in a deficit is holding on, not a problem.
    const balance = await energyRepo
      .localEnergyEstimate(todayDateKey())
      .then((estimate) => weekBalance(estimate.days, todayDateKey()))
      .catch(() => null);
    const who = promptName(await myFirstName());
    // Mel, 2026-10-23: the equipment and its max loads, the limits (« À savoir »).
    const profile = (await readProfile())?.personalInfo?.trainingProfile;
    // Mel's settings are for the coach: a swap prefers his favourites and never
    // needs equipment he did not declare.
    const swapPool = coachCandidates(await trainingRepo.listExercises(), profile?.equipment);
    const swapFavourites = swapPool.filter((exercise) => exercise.settings?.favourite).map((exercise) => exercise.name);
    const allKnown = await trainingRepo.listExercises();
    const swapExcluded = allKnown.filter((exercise) => !swapPool.includes(exercise)).map((exercise) => exercise.name);
    const swapRule = [
      swapFavourites.length
        ? `Pour un "swap", préfère si possible un de ses exercices favoris : ${swapFavourites.join(', ')}.`
        : '',
      profile?.equipment?.length
        ? `Un "swap" ne demande jamais un matériel absent du profil${swapExcluded.length ? ` (donc pas : ${swapExcluded.join(', ')})` : ''}.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    const deficitRule = inDeficit(balance)
      ? `\n${who} est en déficit calorique cette semaine (environ ${Math.round(-balance! / 50) * 50} kcal/j) : une STAGNATION y est attendue, et garder ses performances en perdant du poids est le but. Sur un exercice en STAGNATION, "deload" seulement si l'effort ressenti est élevé (8/10 ou plus) ou si les répétitions baissent ; sinon "propose" faux, et "summary" le dit en une phrase qui rassure (tenir ses perfs en déficit, c'est réussir). Jamais de "swap" pour une stagnation en déficit.`
      : '';
    const { value } = await aiJson(
      `Séance terminée : « ${workout.name} » du ${workout.date}${workout.perceivedEffort ? `, effort ressenti ${workout.perceivedEffort}/10` : ''}${workout.note ? `, note : ${workout.note}` : ''}.

Profil sportif de ${who} :
${describeProfile(profile)}

Exercices, avec leurs ${HISTORY_SESSIONS} dernières séances (la plus récente d'abord) :
${blocks.join('\n\n')}

Séries effectives par muscle dans cette séance (1 par série pour un muscle principal, ½ pour un secondaire) :
${volume.join(', ') || 'muscles inconnus'}

1. Pour CHAQUE exercice ci-dessus, "propose" vrai seulement s'il y a une raison claire de changer quelque chose à la prochaine séance (charge, répétitions, technique) ; sinon faux, sans texte. "text" : la proposition en une phrase (25 mots au plus, avec la charge visée si c'est la charge) ; "reason" : les chiffres qui la justifient.
Un exercice marqué STAGNATION (calculé, fiable) : propose "deload" (une semaine plus légère sur cet exercice : environ 10 % de charge ou un tiers des séries en moins, puis repartir de l'ancienne charge) OU "swap" (une variante précise qui travaille les mêmes muscles principaux, nommée dans "text", faisable avec le même genre de matériel) — "deload" si l'effort ressenti est élevé ou si les répétitions baissent, "swap" si l'exercice plafonne depuis longtemps sans fatigue apparente. "reason" cite la stagnation. Ce conseil écarté par ${who} ne revient qu'avec un fait nouveau.
${swapRule ? `\n${swapRule}` : ''}
Un exercice marqué RECORD ou MIEUX QU'AVANT : pas de proposition à cause de ce progrès seul.${deficitRule}
CHARGE HORS PROPORTION : compare la charge de chaque exercice de cette séance à celles des exercices voisins ci-dessous (mêmes muscles principaux, ou mouvement comparable : un curl plus lourd qu'un rowing, une élévation latérale proche d'un développé militaire…). Propose "down" (la charge visée) ou "technique" SEULEMENT si la charge est hors proportion ET qu'un signe de répétitions mal faites l'accompagne : répétitions qui chutent fortement d'une série à l'autre, nettement moins de répétitions que sur ses autres exercices, ou effort ressenti de 8/10 ou plus. "reason" cite la comparaison et le signe. Jamais si ${who} a expliqué que c'est voulu ou équilibré (un muscle travaillé plus exprès), ni pour un exercice à peine commencé.
PAS LA PEINE DE TROP CHARGER : sur un exercice d'isolation ou un petit muscle (élévations latérales, oiseau, face pull, curls, extensions triceps, mollets, abdos, avant-bras…), des séries de 10 à 20 répétitions contrôlées valent mieux que peu de répétitions lourdes, et ménagent les articulations ; sur un gros exercice polyarticulaire (développés, tractions, rowings, squats, fentes, soulevés), environ 6 à 12. Si ${who} fait sur un exercice d'isolation moins de 8 répétitions avec une charge lourde, propose "technique" : alléger pour faire plus de répétitions bien faites (la charge visée et les répétitions visées), en le disant simplement (ex. « pas la peine de trop charger cet exercice : 15 reps propres valent mieux que 6 lourdes »). Tiens compte de ses objectifs (profil) : pour la force pure, des séries plus courtes sont normales.
Charges de ${who} sur 30 jours (meilleure série normale de chaque exercice) :
${loads.join('\n') || 'aucune'}
Les autres séances des 7 derniers jours (séries par muscle) :
${week.join('\n') || 'aucune'}

2. "review" : en 2 ou 3 phrases, l'équilibre musculaire de la séance À L'INTÉRIEUR DE SON BUT, déduit de son nom (ex. « bas du corps » : quadriceps, fessiers, ischio-jambiers, mollets, adducteurs ; « haut du corps — tirage » : dos, biceps, arrière d'épaule). ${who} suit un programme découpé : les muscles hors de ce but se travaillent les autres jours — ne les mets JAMAIS dans "under". Un muscle central du but qui travaille beaucoup est normal (les fessiers un jour de jambes) : "over" seulement s'il écrase les autres muscles du même but (ex. fessiers 12 séries contre quadriceps 3) ou si la semaine en a déjà beaucoup trop. "under" : un muscle du but laissé de côté. Le conseil porte sur la PROCHAINE séance du même genre (quel exercice remplacer ou ajouter, dans ce même but), jamais sur une séance d'une autre région à faire en plus. Identifiants de la liste uniquement. Rien à redire : listes vides et une phrase qui le dit.${records > 0 ? ` Cette séance a ${records} record(s) ou progrès (RECORD, MIEUX QU'AVANT) : commence "summary" par une phrase qui les fête, en les nommant.` : ''}
3. "lighterWeek" : vrai seulement si ${who} a besoin d'une semaine plus légère dans l'ensemble — plusieurs exercices en STAGNATION (ici ${stalls}) ET un effort ressenti élevé (8/10 ou plus) sur cette séance et les autres de la semaine ; alors "summary" le dit en une phrase (une semaine à volume réduit d'un tiers, puis reprise). Sinon faux.`,
      // Mel, 2026-11-25: written in the app's language (« Tu écris en français »).
      inAppLanguage(SYSTEM),
      REVIEW_SCHEMA,
    );

    const answer = (value ?? {}) as { exercises?: unknown; review?: Record<string, unknown> };
    const at = new Date().toISOString();
    const proposals = new Map(
      (Array.isArray(answer.exercises) ? (answer.exercises as Array<Record<string, unknown>>) : []).map((item) => [
        String(item.exerciseId),
        item,
      ]),
    );
    for (const entry of worked) {
      const item = proposals.get(entry.exercise.id);
      const current = entry.exercise.coach ?? null;
      const text = typeof item?.text === 'string' ? item.text.trim() : '';
      // A swap that names an exercise needing absent equipment is not kept.
      const lowered = text.toLocaleLowerCase('fr');
      const needsAbsent =
        item?.kind === 'swap' && swapExcluded.some((name) => lowered.includes(name.toLocaleLowerCase('fr')));
      if (item?.propose === true && text && !needsAbsent) {
        const coach: ExerciseCoach = {
          kind: EXERCISE_COACH_KINDS.includes(item.kind as ExerciseCoach['kind'])
            ? (item.kind as ExerciseCoach['kind'])
            : 'other',
          text: text.slice(0, 400),
          reason: typeof item.reason === 'string' ? item.reason.trim().slice(0, 600) : '',
          at,
          dismissed: false,
        };
        await trainingRepo.setExerciseCoach(entry.exercise.id, coach);
      } else if (current && !current.dismissed) {
        // Stale: last time's proposal no longer stands. A set-aside one stays,
        // so the coach remembers it.
        await trainingRepo.setExerciseCoach(entry.exercise.id, null);
      }
    }

    const summary = typeof answer.review?.summary === 'string' ? answer.review.summary.trim() : '';
    if (summary) {
      await trainingRepo.setWorkoutCoachReview(workoutId, {
        summary: summary.slice(0, 1_200),
        under: muscleList(answer.review?.under),
        over: muscleList(answer.review?.over),
        at,
        ...(answer.review?.lighterWeek === true && { lighterWeek: true }),
      });
    }
    return true;
  } catch {
    return false;
  } finally {
    reviewing.delete(workoutId);
  }
}

// Mel set a proposal aside: kept, marked, so the coach doesn't make it again.
export async function dismissCoach(exercise: Exercise): Promise<void> {
  if (exercise.coach) await trainingRepo.setExerciseCoach(exercise.id, { ...exercise.coach, dismissed: true });
}
