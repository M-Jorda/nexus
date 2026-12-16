import { ExerciseTrackingType, MealType, type UserProfile } from '@nexus/types';
import { database } from '../offline/database';
import { newId } from '../offline/id';
import { createMeal } from '../offline/meals-repo';
import { logWeight } from '../offline/weight-repo';
import { saveProfile } from '../offline/profile-store';
import {
  addExercise,
  createExercise,
  createWorkout,
  finishWorkout,
  setCompleted,
  upsertSet,
} from '../offline/training-repo';
import { addSocle, createBattle } from '../offline/voies-repo';
import { logHabit } from '../offline/habits-repo';
import type { DailyActivityModel } from '../offline/models/DailyActivityModel';
import type { WatchSessionModel } from '../offline/models/WatchSessionModel';
import { addDaysKey } from '../lib/week';
import { todayDateKey } from '../lib/format';
import { locale } from '../i18n';

// Mel, 2026-11-07 — the web demo opens on a lived-in account, not an empty
// one: five weeks of a fictional person (Alex) losing weight while training —
// meals, weigh-ins, the watch's days and runs, strength sessions, Cap's
// projects and habits. The same every time (a seeded random), written in
// memory through the app's own repos, gone when the page closes.

const DAYS = 35;

// Mulberry32: a small seeded random, so the demo is the same for everyone.
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Food = [
  names: [fr: string, en: string, es: string],
  kcal: number,
  p: number,
  c: number,
  f: number,
  qty: number,
  unit: string,
];

const FOODS: Record<MealType, Food[]> = {
  [MealType.BREAKFAST]: [
    [['Flocons d’avoine', 'Oatmeal', 'Copos de avena'], 300, 11, 54, 6, 80, 'g'],
    [['Yaourt grec et miel', 'Greek yogurt with honey', 'Yogur griego con miel'], 210, 17, 22, 6, 200, 'g'],
    [['Tartines complètes', 'Wholemeal toast', 'Tostadas integrales'], 250, 9, 44, 4, 1, 'portion'],
    [['Œufs brouillés', 'Scrambled eggs', 'Huevos revueltos'], 220, 15, 2, 16, 1, 'portion'],
  ],
  [MealType.LUNCH]: [
    [['Poulet, riz et brocoli', 'Chicken, rice and broccoli', 'Pollo, arroz y brócoli'], 620, 48, 70, 14, 1, 'portion'],
    [['Salade de quinoa au thon', 'Tuna quinoa salad', 'Ensalada de quinoa con atún'], 540, 36, 55, 18, 1, 'portion'],
    [['Pâtes bolognaise', 'Spaghetti bolognese', 'Espaguetis a la boloñesa'], 680, 32, 85, 20, 1, 'portion'],
    [['Bowl saumon avocat', 'Salmon avocado bowl', 'Bowl de salmón y aguacate'], 650, 35, 58, 28, 1, 'portion'],
  ],
  [MealType.DINNER]: [
    [['Omelette et légumes', 'Vegetable omelette', 'Tortilla de verduras'], 420, 27, 12, 28, 1, 'portion'],
    [['Saumon et patate douce', 'Salmon and sweet potato', 'Salmón y boniato'], 560, 38, 45, 22, 1, 'portion'],
    [['Soupe de lentilles', 'Lentil soup', 'Sopa de lentejas'], 380, 22, 55, 6, 1, 'portion'],
    [['Pizza maison', 'Homemade pizza', 'Pizza casera'], 780, 30, 90, 30, 1, 'portion'],
  ],
  [MealType.SNACK]: [
    [['Pomme', 'Apple', 'Manzana'], 80, 0, 21, 0, 1, 'pièce'],
    [['Amandes', 'Almonds', 'Almendras'], 170, 6, 6, 15, 30, 'g'],
    [['Shake protéiné', 'Protein shake', 'Batido de proteínas'], 150, 25, 6, 3, 1, 'portion'],
  ],
};

const LANG = { fr: 0, en: 1, es: 2 } as const;

function at(day: string, hour: number, minute = 0): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!, hour, minute);
}

const TEXTS = {
  fr: {
    battle: 'Courir un 10 km en moins de 55 min',
    why: 'Me prouver que je peux tenir un objectif sur deux mois.',
    steps: ['3 sorties par semaine', 'Une sortie longue de 8 km', 'Test chrono 5 km', 'Le 10 km'],
    habits: ['10 000 pas', 'Lire 20 minutes', 'Au lit avant 23 h'],
    push: 'Haut du corps',
    legs: 'Jambes',
    pull: 'Dos et biceps',
  },
  en: {
    battle: 'Run a 10K in under 55 minutes',
    why: 'Prove to myself I can hold a goal for two months.',
    steps: ['3 runs a week', 'An 8 km long run', '5K time trial', 'The 10K'],
    habits: ['10,000 steps', 'Read 20 minutes', 'In bed before 11 pm'],
    push: 'Upper body',
    legs: 'Legs',
    pull: 'Back and biceps',
  },
  es: {
    battle: 'Correr 10 km en menos de 55 minutos',
    why: 'Demostrarme que puedo mantener un objetivo dos meses.',
    steps: ['3 salidas por semana', 'Una salida larga de 8 km', 'Test de 5 km', 'Los 10 km'],
    habits: ['10 000 pasos', 'Leer 20 minutos', 'En la cama antes de las 23 h'],
    push: 'Tren superior',
    legs: 'Piernas',
    pull: 'Espalda y bíceps',
  },
};

export async function seedDemo(): Promise<void> {
  const rand = random(42);
  const lang = locale();
  const texts = TEXTS[lang];
  const today = todayDateKey();
  const first = addDaysKey(today, -(DAYS - 1));
  const day = (i: number) => addDaysKey(first, i);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)]!;

  const profile: UserProfile = {
    id: 'demo',
    email: 'demo@nexus.app',
    nutritionTargets: { calories: 2200, protein: 150, carbs: 230, fat: 70 },
    personalInfo: {
      firstName: 'Alex',
      dateOfBirth: '1995-04-12',
      sex: 'male',
      heightCm: 178,
      country: null,
      city: null,
      photoUrl: null,
      note: null,
      links: [],
      targetWeightKg: 76,
      targetWeightDate: addDaysKey(today, 90),
      stepsGoal: 9000,
    } as UserProfile['personalInfo'],
  };
  await saveProfile(profile);

  // Weigh-ins: 82.6 kg → about 80.4 kg, most mornings.
  for (let i = 0; i < DAYS; i++) {
    if (rand() < 0.2 && i !== DAYS - 1) continue;
    const trend = 82.6 - (2.2 * i) / (DAYS - 1);
    await logWeight({ date: day(i), weightKg: Math.round((trend + (rand() - 0.5) * 0.6) * 10) / 10 });
  }

  // Meals: three a day and often a snack; today, breakfast and lunch only.
  for (let i = 0; i < DAYS; i++) {
    const types = [MealType.BREAKFAST, MealType.LUNCH, MealType.DINNER];
    if (rand() < 0.6) types.push(MealType.SNACK);
    for (const type of i === DAYS - 1 ? types.slice(0, 2) : types) {
      const [names, kcal, protein, carbs, fat, quantity, unit] = pick(FOODS[type]);
      await createMeal({
        date: day(i),
        mealType: type,
        food: names[LANG[lang]],
        calories: kcal,
        protein,
        carbs,
        fat,
        quantity,
        unit,
      });
    }
  }

  // Strength: three sessions a week, the loads going up.
  const exercise = async (name: string, rest = 120) =>
    createExercise({ name, trackingType: ExerciseTrackingType.WEIGHT_REPS, restSeconds: rest });
  const lifts = {
    bench: await exercise('Bench press', 150),
    ohp: await exercise('Overhead press'),
    squat: await exercise('Back squat', 180),
    rdl: await exercise('Romanian deadlift', 150),
    row: await exercise('Barbell row'),
    pullup: await createExercise({ name: 'Pull-up', trackingType: ExerciseTrackingType.BODYWEIGHT_REPS }),
  };
  const plans: Array<{ name: string; blocks: Array<[string, number, number]> }> = [
    {
      name: texts.push,
      blocks: [
        [lifts.bench, 60, 8],
        [lifts.ohp, 37.5, 8],
      ],
    },
    {
      name: texts.legs,
      blocks: [
        [lifts.squat, 80, 6],
        [lifts.rdl, 70, 8],
      ],
    },
    {
      name: texts.pull,
      blocks: [
        [lifts.row, 55, 8],
        [lifts.pullup, 0, 7],
      ],
    },
  ];
  let session = 0;
  for (let i = 0; i < DAYS - 1; i++) {
    const weekday = at(day(i), 12).getDay();
    if (![1, 3, 5].includes(weekday)) continue;
    const plan = plans[session % plans.length]!;
    const progress = Math.floor(session / plans.length);
    const start = at(day(i), 18, 30);
    const id = await createWorkout({ name: plan.name, date: day(i), startedAt: start });
    let clock = start.getTime() + 5 * 60_000;
    for (const [exerciseId, base, reps] of plan.blocks) {
      const entry = await addExercise(id, exerciseId);
      for (let set = 0; set < 3; set++) {
        const setId = await upsertSet(
          { workoutExerciseId: entry },
          base
            ? { reps: reps - (set === 2 ? 1 : 0), weightKg: base + progress * 2.5 }
            : { reps: reps + progress - set },
        );
        clock += 3 * 60_000;
        await setCompleted(setId, true, new Date(clock));
      }
    }
    await finishWorkout(id, { endedAt: new Date(clock + 5 * 60_000), perceivedEffort: 7 + (session % 2) });
    session++;
  }

  // The watch: each day's steps, sleep and resting heart rate; two runs a week.
  await database.write(async () => {
    for (let i = 0; i < DAYS; i++) {
      const isToday = i === DAYS - 1;
      await database.get<DailyActivityModel>('daily_activities').create((row) => {
        row._raw.id = newId();
        row.date = day(i);
        row.steps = isToday ? 5400 : Math.round(6500 + rand() * 6000);
        row.activeKcal = null;
        row.totalKcal = null;
        row.restingHeartRate = Math.round(58 - (i / DAYS) * 3 + rand() * 3);
        row.sleepMinutes = Math.round(400 + rand() * 80);
        row.distanceM = null;
        row.elevationM = null;
        row.deepSleepMinutes = null;
        row.remSleepMinutes = null;
        row.lightSleepMinutes = null;
        row.awakeMinutes = null;
        row.spo2Avg = null;
        row.spo2Min = null;
        row.syncKey = '';
        row.pendingSync = false;
        row.deleted = false;
        row.updatedAt = new Date();
      });
      const weekday = at(day(i), 12).getDay();
      if (isToday || ![2, 6].includes(weekday)) continue;
      const km = weekday === 6 ? 7 + rand() * 2 : 4.5 + rand() * 1.5;
      const pace = 6.1 - (i / DAYS) * 0.4; // min/km
      const start = at(day(i), weekday === 6 ? 9 : 7, 30);
      const minutes = km * pace;
      await database.get<WatchSessionModel>('watch_sessions').create((row) => {
        row._raw.id = newId();
        row.date = day(i);
        row.startAt = start;
        row.endAt = new Date(start.getTime() + minutes * 60_000);
        row.kind = 'run';
        row.exerciseType = 56;
        row.title = null;
        row.source = null;
        row.avgHeartRate = Math.round(150 + rand() * 10);
        row.maxHeartRate = Math.round(172 + rand() * 8);
        row.distanceM = Math.round(km * 1000);
        row.elevationM = Math.round(20 + rand() * 40);
        row.activeKcal = Math.round(km * 68);
        row.steps = Math.round(km * 1350);
        row.linkedWorkoutId = null;
        row.routeJson = null;
        row.routePushed = null;
        row.syncKey = '';
        row.pendingSync = false;
        row.deleted = false;
        row.updatedAt = new Date();
      });
    }
  });

  // Cap: a project with its steps, and three habits kept most days.
  await createBattle({ title: texts.battle, deadline: addDaysKey(today, 45), steps: texts.steps, why: texts.why });
  for (const [index, name] of texts.habits.entries()) {
    const habitId = await addSocle({ name, required: index === 0 });
    for (let i = DAYS - 14; i < DAYS - 1; i++) {
      if (rand() < 0.8) await logHabit(habitId, true, day(i));
    }
  }
}
