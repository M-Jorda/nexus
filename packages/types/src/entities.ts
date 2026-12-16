import type { TargetsPeriod } from './nutrition-targets'
import type { ExerciseTrackingType, Frequency, MealType } from './enums'
import type { CalendarKind, EventAutoRule, EventRecurrence } from './calendar'
import type { ExerciseSettings } from './exercise-settings'
import type { AppLocale } from './prompt-language'
import type { XpProof, XpRing } from './xp-rules'

export interface User {
  id: string
  email: string
  passwordHash: string
  totpSecret: string | null
  totpEnabled: boolean
  nutritionTargets: NutritionTargets | null
  createdAt: string
  updatedAt: string
}

export interface Note {
  id: string
  userId: string
  content: string
  tags: string[]
  language: string | null
  pendingTranscription: boolean
  // Set once the AI has sorted the note (Story 17.2); the dictation screen
  // waits for it to schedule the reminders the note produced.
  sortedAt?: string | null
  // Phone only (Story 28.1): not sent to the PC yet.
  pendingSync?: boolean
  // Mel, 2026-10-05 — its place in Esprit (absent from older copies).
  genreId?: string | null
  importance?: NoteImportance | null
  classifiedAt?: string | null
  genreProposal?: GenreProposal | null
  // Mel, 2026-10-10: when archived (out of the list, kept and searchable).
  archivedAt?: string | null
  // Mel, 2026-10-17: a fiche the AI wrote from Mel's notes — their ids
  // (absent or empty for Mel's own notes).
  sourceIds?: string[]
  createdAt: string
  updatedAt: string
}

// Mel, 2026-10-05 — Esprit's genres and importance.
// 'high': to read again; 'normal'; 'app': written to feed the app (a task,
// a reminder, a fact), hidden from the list by default.
export type NoteImportance = 'high' | 'normal' | 'app'

export const GENRE_COLORS = ['amber', 'teal', 'violet', 'rose', 'sky', 'lime', 'coral', 'slate'] as const
export type GenreColor = (typeof GENRE_COLORS)[number]

export interface NoteGenre {
  id: string
  name: string
  color: GenreColor
  // What belongs there (the AI files by it).
  description: string
  // 'proposed' until Mel accepts it.
  status: 'proposed' | 'active'
  createdAt: string
  updatedAt: string
}

// The AI hesitated: the genres it suggests (some may still be proposed).
export interface GenreProposal {
  options: string[]
}

// What Mel decided for a note, sent with it through sync.
export interface NoteChoice {
  importance?: NoteImportance | undefined
  genreId?: string | undefined
  // A genre Mel names (created at once, active).
  newGenreName?: string | undefined
  // Mel, 2026-10-10: archived (true) or back in the list (false).
  archived?: boolean | undefined
}

export interface Dream {
  id: string
  userId: string
  title: string | null
  narrative: string
  emotions: string[]
  symbols: string[]
  clarityRating: number | null
  createdAt: string
  updatedAt: string
}

export interface Habit {
  id: string
  userId: string
  name: string
  icon: string
  colour: string
  frequency: Frequency
  streak: number
  completedToday: boolean
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface HabitLog {
  id: string
  habitId: string
  userId: string
  date: string
  completed: boolean
  createdAt: string
}

export interface NutritionTargets {
  calories: number
  protein: number
  carbs: number
  fat: number
}

export interface MealEntry {
  id: string
  userId: string
  date: string
  mealType: MealType
  food: string
  calories: number
  protein: number
  carbs: number
  fat: number
  quantity: number
  unit: string
  // Mel, 2026-10-05: estimated by the AI from a photo (absent on older copies).
  estimated?: boolean
  // Mel, 2026-11-30: when it was eaten, "HH:mm" local — the time it was
  // added, changeable (absent on older copies: read createdAt's).
  time?: string | null
  createdAt: string
}

// Mel, 2026-10-06 — the muscles a mannequin can show, front and back. A
// closed list: the AI picks from it, the drawing knows every one.
export const MUSCLE_IDS = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'traps',
  'upper_back',
  'lats',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
] as const
export type MuscleId = (typeof MUSCLE_IDS)[number]

// Which muscles an exercise works — chosen by the AI, corrected by Mel.
export interface ExerciseMuscles {
  primary: MuscleId[]
  secondary: MuscleId[]
  by: 'ai' | 'mel'
  // Mel, 2026-10-06: its entry in free-exercise-db (photos, instructions),
  // matched by the AI; null: none, or Mel said it wasn't this one;
  // absent: not looked for yet.
  catalogId?: string | null
  // Mel, 2026-10-21: the instructions the AI chose them with (MUSCLES_REV);
  // absent: the first ones, which listed every stabiliser — asked again.
  rev?: number
}

export const MUSCLES_REV = 2

// The AI coach's last word on an exercise, written after a session.
// `dismissed`: Mel set it aside — the coach only comes back with a new reason.
// Mel, 2026-10-17 — after a long stall: `deload` (a lighter week on it) or
// `swap` (a variant in its place).
export const EXERCISE_COACH_KINDS = ['up', 'down', 'keep', 'technique', 'deload', 'swap', 'other'] as const
export interface ExerciseCoach {
  kind: (typeof EXERCISE_COACH_KINDS)[number]
  text: string
  reason: string
  at: string
  dismissed: boolean
}

// Mel, 2026-10-23 — « expliquer au coach » what the numbers can't say (« j'ai
// changé le mouvement, c'est plus dur »): kept, read by the coach after every
// session. movementChangedOn: from that day the movement is done another way —
// the sessions before no longer count to compare (stall, records).
export interface ExerciseCoachNote {
  at: string
  text: string
  movementChangedOn?: string
}

export const COACH_NOTES_MAX = 20

// The AI coach's reading of a finished session's muscle balance.
export interface WorkoutCoachReview {
  summary: string
  under: MuscleId[]
  over: MuscleId[]
  at: string
  // Mel, 2026-10-17: a lighter week advised (stalls, high effort).
  lighterWeek?: boolean
}

export interface Exercise {
  id: string
  name: string
  trackingType: ExerciseTrackingType
  restSeconds: number | null
  isSeeded: boolean
  archived: boolean
  // Mel, 2026-10-06 (absent from older servers).
  muscles?: ExerciseMuscles | null
  coach?: ExerciseCoach | null
  coachNotes?: ExerciseCoachNote[] | null
  // Story 32.1: equipment, load unit, default sets and reps, favourite.
  settings?: ExerciseSettings | null
  createdAt: string
  updatedAt: string
}

export interface WorkoutLog {
  id: string
  userId: string
  date: string
  name: string
  startedAt: string | null
  endedAt: string | null
  note: string | null
  perceivedEffort: number | null
  // 0–3, felt the day after; where, free text.
  soreness: number | null
  sorenessNote: string | null
  // Story 27.1: the watch's during the session (absent from older servers).
  avgHeartRate?: number | null
  maxHeartRate?: number | null
  // Mel, 2026-10-06: the AI coach's reading once the session is over.
  coachReview?: WorkoutCoachReview | null
  exercises: WorkoutExercise[]
  createdAt: string
  updatedAt: string
}

export interface WorkoutExercise {
  id: string
  position: number
  note: string | null
  // Mel, 2026-10-06 — entries sharing a supersetId (next to each other) form
  // one superset; restSeconds: this entry's own rest inside it (null: none
  // set — the exercise's own after the round's last, else straight on).
  supersetId?: string | null
  restSeconds?: number | null
  // Story 30.2 — the part of the session it belongs to (session-sections.ts);
  // null or absent: the main one, "Séance".
  section?: string | null
  exercise: Exercise
  sets: WorkoutSet[]
}

// Which metrics are set depends on exercise.trackingType. completedAt null =
// planned (pre-filled by "Refaire"), not performed.
export interface WorkoutSet {
  id: string
  position: number
  reps: number | null
  weightKg: number | null
  durationSec: number | null
  distanceM: number | null
  elevationM: number | null
  rpe: number | null
  // Mel, 2026-10-23: « Tempo 3-2-1 », « 1½ »… (harder without more reps); null
  // or absent: normal. Sets compare only within the same variant.
  variant?: string | null
  // Story 30.2 — a skill's best hold (its attempts are in `reps`, its practice
  // time in `durationSec`).
  holdSec?: number | null
  completedAt: string | null
}

export interface Event {
  id: string
  userId: string
  title: string
  date: string
  startTime: string | null
  endTime: string | null
  description: string | null
  allDay: boolean
  createdAt: string
  updatedAt: string
  // Mel, 2026-09-27 — the calendar's rules (see calendar.ts).
  kind: CalendarKind
  endDate: string | null
  recurrence: EventRecurrence | null
  recurrenceDays: number[]
  recurrenceUntil: string | null
  priority: number
  autoRule: EventAutoRule | null
  remindDaysBefore: number | null
  categoryId: string | null
  // Story 32.2: where it happens (free text, null when none).
  place: string | null
}

// A domain and its colour (Sport, 42 / Travail, ...), editable.
export interface EventCategory {
  id: string
  name: string
  color: string
  position: number
}

export type PersonLinkType = 'phone' | 'email' | 'github' | 'linkedin' | 'website'

export interface PersonLink {
  type: PersonLinkType
  value: string
}

export interface Person {
  id: string
  userId: string
  name: string
  photoUrl: string | null
  relationType: string | null
  note: string | null
  links: PersonLink[]
  // Story 17.1: "MM-DD", set by Mel or found by the AI in a dictation.
  birthday?: string | null
  createdAt: string
  updatedAt: string
}

// Mel, 2026-11-04 — « sauvegarder des superset, et les importer à d'autres
// séances »: a superset kept by name — its exercises in order, each one's rest
// inside it and its sets as targets (imported unchecked).
export interface SavedSupersetSet {
  reps: number | null
  weightKg: number | null
  durationSec: number | null
  distanceM: number | null
  elevationM: number | null
  variant: string | null
}

export interface SavedSuperset {
  id: string
  name: string
  exercises: Array<{ exerciseId: string; restSeconds: number | null; sets: SavedSupersetSet[] }>
}

// Story 30.2 — a part of a session; an empty name: the built-in's own.
export interface SessionSection {
  id: string
  name: string
}

// A section's exercises kept by name, to bring into another session in one
// touch; `linked`: in the superset of the one above.
export interface SavedBlock {
  id: string
  name: string
  section: string
  exercises: Array<SavedSuperset['exercises'][number] & { linked: boolean }>
}

export interface PersonalInfo {
  // Mel, 2026-10-08: how the AI calls the user (prompt-name.ts); null:
  // "l'utilisateur".
  firstName?: string | null
  // Mel, 2026-11-04 (NEXUS Alpha): the invitation code the account was
  // created with, and its end of beta (YYYY-MM-DD; past it, no new build is
  // offered — apps/api/src/routes/app). Written by the server only.
  invite?: string | null
  betaEndsOn?: string | null
  // Mel, 2026-10-10 — Cap: the week's three priorities (`week`: its Monday).
  weekPriorities?: { week: string; items: string[] } | null
  // Mel, 2026-11-04: the supersets kept to bring into other sessions.
  savedSupersets?: SavedSuperset[]
  // Story 30.2: the sections' names, additions and order, and the saved blocks.
  sessionSections?: SessionSection[]
  savedBlocks?: SavedBlock[]
  // Mel, 2026-10-17: the week before, kept when the next one's are written
  // (from Saturday on), for the Sunday review (training-insights.ts).
  previousWeekPriorities?: { week: string; items: string[] } | null
  dateOfBirth: string | null
  sex: string | null
  heightCm: number | null
  country: string | null
  city: string | null
  photoUrl: string | null
  note: string | null
  links: PersonLink[]
  targetWeightKg: number | null
  targetWeightDate: string | null
  // Mel, 2026-09-26: the daily steps goal (Accueil steps tile).
  stepsGoal?: number | null
  // Mel, 2026-10-04: the real resting metabolism (kcal/day; null: NEXUS's
  // own estimate), the chosen daily deficit (negative: a surplus) and dated
  // weight milestones, oldest date first.
  bmrKcal?: number | null
  // Mel, 2026-10-06: the week's mean weight when bmrKcal was set or last
  // moved — each Sunday the metabolism follows the weight from there
  // (apps/api/src/lib/metabolism-rebase.ts). Written by the server only.
  bmrWeightKg?: number | null
  dailyDeficitKcal?: number | null
  weightGoals?: WeightGoal[]
  // Mel's word on a logged day (date → complete or not), overriding the
  // "under 60 % of the metabolism" rule; the last 120 days are kept.
  intakeOverrides?: Record<string, boolean>
  // Mel, 2026-12-03: the calorie goals left behind, each until its last day
  // (nutrition-targets.ts). Written by the server, mirrored by the phone.
  targetsHistory?: TargetsPeriod[]
  // Mel, 2026-10-06: the training questionnaire.
  trainingProfile?: TrainingProfile | null
  // Mel, 2026-11-25 — the app's language (sent by the phone at start and when
  // it changes), so what the PC writes — the week's review, the month's
  // pause — reads in it. Absent: French.
  appLocale?: AppLocale | null
}

// Mel, 2026-10-06 — what Mel trains for and with: the AI coach plans
// sessions and balancing exercises from it.
export const TRAINING_GOALS = ['strength', 'muscle', 'endurance', 'fat_loss', 'mobility', 'skills', 'health'] as const
export const TRAINING_LEVELS = ['beginner', 'intermediate', 'advanced'] as const
export const TRAINING_EQUIPMENT = [
  'bodyweight',
  'pullup_bar',
  'dip_bars',
  'rings',
  'bands',
  'dumbbells',
  'kettlebell',
  'barbell',
  'bench',
  'machines',
  'cables',
] as const
export const TRAINING_PLACES = ['home', 'gym', 'outdoor', 'mixed'] as const

export interface TrainingProfile {
  goals: Array<(typeof TRAINING_GOALS)[number]>
  level: (typeof TRAINING_LEVELS)[number]
  equipment: Array<(typeof TRAINING_EQUIPMENT)[number]>
  place: (typeof TRAINING_PLACES)[number]
  // Per session.
  minutes: number
  perWeek: number
  // Pains, limits, wishes — free text.
  notes: string | null
  // Story 30.3: what Mel wants to achieve. Absent on an older app, which must
  // not erase it.
  objectives?: TrainingObjective[]
}

export const OBJECTIVE_KINDS = ['skill', 'mobility'] as const

export interface TrainingObjective {
  id: string
  name: string
  kind: (typeof OBJECTIVE_KINDS)[number]
  // Where Mel stands and what is aimed at, free text.
  today: string | null
  target: string | null
  // YYYY-MM-DD: the last time `today` was confirmed.
  checkedAt: string
}

export interface WeightGoal {
  weightKg: number
  date: string
  // Mel, 2026-10-10 — a major milestone (the coach proposes a reward) or a
  // minor one; absent = decided by its place (weight-goals.ts::isMajor).
  major?: boolean | undefined
  // The reward chosen in advance for a major one.
  reward?: string | null | undefined
}

// Append-only — a new entry never overwrites an earlier one, even logged the
// same day, so the full history is always available for the weight
// evolution chart.
export interface WeightLog {
  id: string
  userId: string
  date: string
  weightKg: number
  // Mel, 2026-10-04: the waist taken with it, if any.
  waistCm?: number | null
  createdAt: string
}

// Mel, 2026-10-04 — the evening's felt energy (1–5) and what the morning
// forecast said, one per day.
export interface EnergyRating {
  id: string
  date: string
  rating: number
  forecast: number | null
  updatedAt: string
}

// Story 31.1 — one gain in the journey's ledger, earned by one action
// (source, sourceId). Written by the phone's scanner, synced like the rest.
export interface XpEvent {
  id: string
  // The local day the action happened, YYYY-MM-DD.
  day: string
  ring: XpRing
  source: string
  sourceId: string
  // What was granted, after the proof's multiplier and the day's cap.
  amount: number
  proof: XpProof
  rulesVersion: number
  // Earned by the first backfill over the history ("Héritage").
  legacy: boolean
  // Story 31.3: the streak's bonus (in percent) frozen into the amount when it
  // was earned; 0 for an event earned before the streak or from the Héritage.
  bonusPct: number
  createdAt: string
  updatedAt: string
}

// Story 31.4 — the quest Mel accepted for one week (Monday to Sunday): the goals
// kept, never the progress (it is derived from the ledger each time). One per
// week. `bonusXp` is what the result paid, 0 until the week is resolved.
export interface WeeklyQuestGoal {
  kind: 'sessions' | 'lessons' | 'habit'
  target: number
  ring: XpRing
  ref?: string
}
export interface WeeklyQuest {
  id: string
  // The Monday of the week, YYYY-MM-DD.
  weekStart: string
  goals: WeeklyQuestGoal[]
  status: 'open' | 'done' | 'failed'
  bonusXp: number
  resolvedAt: string | null
  createdAt: string
  updatedAt: string
}

// Story 31.5 — the weekly chapter of the adventure: one per week, written once
// (by Gemini from the week's facts, or by the template) and never rewritten.
// `facts` is the ChapterFacts object it was written from (JSON).
export interface Chapter {
  id: string
  // The Monday of the week, YYYY-MM-DD.
  weekStart: string
  text: string
  origin: 'gemini' | 'template'
  regionId: string
  facts: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

// Mel, 2026-10-06 — the journal: one page a day.
export interface JournalAnswer {
  question: string
  answer: string
}
export interface JournalEntry {
  id: string
  date: string
  // 1–5 (😣 … 😄); the evening examen sets it too.
  mood: number | null
  answers: JournalAnswer[] | null
  content: string
  updatedAt: string
}

// Mel, 2026-10-04 — a progress photo on a weigh-in's day.
export interface WeightPhoto {
  id: string
  date: string
  weightLogId: string | null
  createdAt: string
}

// Story 30.4 — Mel's own photo of an exercise (one per exercise).
export interface ExercisePhoto {
  id: string
  exerciseId: string
  createdAt: string
}

export type MentionEntryType = 'note' | 'dream' | 'event'

export interface Mention {
  id: string
  personId: string
  userId: string
  entryType: MentionEntryType
  entryId: string
  createdAt: string
}

// Returned by GET /people/:id/mentions — the raw Mention plus enough of the
// mentioned Entry to render it without a second round-trip per row.
export interface MentionWithEntry extends Mention {
  entryPreview: string
  entryDate: string | null
}

// ── Epic 17: Mémoire (PRD §4.11) ───────────────────────────────────────────
// Items are created by Mel ("user") or by the AI sorting a note ("ai");
// sourceNoteId opens the original dictation/note.
export type ItemOrigin = 'ai' | 'user'

// Mel, 2026-10-10 — a task can also be a line of the evening examen's plan
// for the next day ('plan'), or one said not done at the next examen
// ('missed'): both stay out of the calendar, the lists and the reminders.
export type TaskOrigin = ItemOrigin | 'plan' | 'missed'

export interface Task {
  id: string
  title: string
  dueDate: string | null // YYYY-MM-DD
  dueTime: string | null // HH:MM
  done: boolean
  doneAt: string | null
  origin: TaskOrigin
  sourceNoteId: string | null
  // Epic 23 (Feu): the battle this task is a step of.
  battleId: string | null
  // Mel, 2026-10-10: its place among the project's steps (dragged).
  position?: number | null
  createdAt: string
  updatedAt: string
}

export interface Place {
  id: string
  name: string
  address: string | null
  note: string | null
  factCount: number
  origin: ItemOrigin
  sourceNoteId: string | null
  createdAt: string
  updatedAt: string
}

export interface Fact {
  id: string
  personId: string | null
  placeId: string | null
  text: string
  origin: ItemOrigin
  sourceNoteId: string | null
  createdAt: string
  updatedAt: string
}

export type CardKind = 'notion' | 'stumble'
export type CardContext = 'school' | 'work'

export interface Card {
  id: string
  kind: CardKind
  title: string
  body: string
  problem: string | null
  fix: string | null
  project: string | null
  context: CardContext | null
  origin: ItemOrigin
  sourceNoteId: string | null
  // Epic 22 (Eau): the socle this notion was learnt for.
  habitId: string | null
  // Epic 24 (Vent): the other school it came from (a book, a video, someone).
  source: string | null
  personId: string | null
  createdAt: string
  updatedAt: string
}

export type AiActionStatus = 'applied' | 'undone' | 'pending_confirmation' | 'refused'
export type AiActionEntity = 'task' | 'event' | 'place' | 'fact' | 'card' | 'person' | 'application' | 'interview' | 'recipe_draft'

export interface AiAction {
  id: string
  action: 'create' | 'set_birthday' | 'update_application'
  entityType: AiActionEntity
  entityId: string
  summary: string
  status: AiActionStatus
  sourceNoteId: string | null
  // First words of the source note, for grouping by dictation in the log.
  sourceNoteExcerpt: string | null
  createdAt: string
  undoneAt: string | null
}

// ── Epic 18 ────────────────────────────────────────────────────────────────
export type ApplicationStatus = 'applied' | 'interview' | 'offer' | 'rejected'

export interface JobInterview {
  id: string
  date: string | null // YYYY-MM-DD
  notes: string | null
  sourceNoteId: string | null
  createdAt: string
}

export interface JobApplication {
  id: string
  company: string
  role: string | null
  status: ApplicationStatus
  appliedAt: string | null // YYYY-MM-DD
  notes: string | null
  origin: ItemOrigin
  sourceNoteId: string | null
  interviews: JobInterview[]
  // Notions stumbled on during its interviews (Cards with applicationId).
  cards: Card[]
  createdAt: string
  updatedAt: string
}

// Per 100 g, from CIQUAL; null when the AI's ingredient wasn't found.
export interface RecipeDraftIngredient {
  name: string
  grams: number
  match: { name: string; calories: number; protein: number; carbs: number; fat: number } | null
}

export interface RecipeDraft {
  id: string
  name: string
  portions: number
  ingredients: RecipeDraftIngredient[]
  origin: ItemOrigin
  sourceNoteId: string | null
  createdAt: string
}

// FR-39 — what comes back before an interview or a code correction.
export type EventKind = 'interview' | 'correction'

export interface RevisionEvent {
  eventId: string
  title: string
  date: string // YYYY-MM-DD
  startTime: string | null
  kind: EventKind
  // 'rule': inferred from the title; 'user': Mel set it.
  kindSource: 'rule' | 'user'
  itemCount: number
}

export interface Revision {
  event: RevisionEvent
  items: Card[]
}

// The Accueil "à revoir" tile.
export interface Review {
  tasks: Task[]
  card: Card | null
}

// Epic 19 (FR-43) — the daily dev digest.
// Mel, 2026-11-11 — the reading page: the article's section, a summary in
// French and its popularity ("253 pts HN"), when the e-mail gives them.
export type DigestTopic =
  | 'embedded'
  | 'systems'
  | 'cpp'
  | 'gamedev'
  | 'ai'
  | 'xr'
  | 'hpc'
  | 'web'
  | 'security'
  | 'opensource'
  | 'tech'
  | 'discovery'
  | 'career'
  | 'law'

// Mel, 2026-11-12 — the digest's new layout: a detailed subject in parts
// (« C'est quoi ? », « Ce qui s'est passé »…), a short item (« brève ») as
// lines. A line starting "• " is a list item; `code` and **bold** inline.
export interface DigestSection {
  heading: string
  lines: string[]
}
export interface DigestSource {
  label: string
  url: string
}
export interface DigestWord {
  term: string
  definition: string
}

export interface DigestArticle {
  title: string
  url: string
  source: string // the site's host, e.g. "dev.to"
  topic?: DigestTopic | null
  summary?: string | null
  meta?: string | null
  keptCardId: string | null
  readAt?: string | null
  // The new layout (absent on digests read before it).
  kind?: 'detailed' | 'brief' | null
  sections?: DigestSection[] | null
  forYou?: string[] | null
  words?: DigestWord[] | null
  sources?: DigestSource[] | null
  // The e-mail it came from (a day is made of several).
  mailId?: string | null
}

export interface Digest {
  id: string
  day: string // YYYY-MM-DD (Paris)
  subject: string
  receivedAt: string
  articles: DigestArticle[]
  // The e-mail's « En bref » / « L'essentiel » lines, when it has them.
  brief?: string[] | null
  // Every e-mail the day is made of (1/2, 2/2, a later complement).
  mailIds?: string[] | null
}

// Epic 20 — the coach.
export type CoachAlertKind =
  | 'protein_low'
  | 'calories_high'
  | 'no_workout'
  | 'weight_flat'
  | 'sleep_short'
  | 'sleep_deep_low'
  | 'spo2_low'
  // Mel, 2026-10-04 — the weight coach.
  | 'protein_in_deficit'
  | 'pace_fast'
  | 'plateau'
  | 'diet_break'
  | 'milestone_reached'
  | 'note_link'
  | 'battle'

export interface CoachAlert {
  id: string
  kind: CoachAlertKind
  title: string
  body: string
  sourceNoteId: string | null
  createdAt: string
}

export interface WeeklyReview {
  id: string
  weekStart: string // Monday, YYYY-MM-DD
  title: string
  wins: string[]
  improve: string
  tip: string
  motivation: string
  // Epic 22 (Eau): a goal worth adjusting after the week (steps only for now).
  adjust?: { stepsGoal: { from: number; to: number; average: number } } | null
  createdAt: string
}

export interface Coach {
  review: WeeklyReview | null
  alerts: CoachAlert[]
}

// Epic 21 — La Voie, la Terre: the daily foundation.
export type SocleRule = 'steps' | 'workout'

export interface PracticeSocle {
  habitId: string
  name: string
  // Required socles make a full day; secondary ones only count for themselves.
  required: boolean
  autoRule: SocleRule | null
  done: boolean
  streak: number
  // Steps rule: today's steps against the goal.
  progress: { value: number; goal: number } | null
  // Epic 22 (Eau): missed the last two days → the minimal version is offered.
  minimal: string | null
  struggling: boolean
  learnings: number
  // Mel, 2026-10-10 — done N times a week (null: every day), and this week's
  // count against it.
  timesPerWeek: number | null
  week: { done: number; target: number } | null
}

export interface Principle {
  number: number // 1–9
  title: string
  question: string
}

export interface Practice {
  date: string // Paris day
  socles: PracticeSocle[]
  // Consecutive days with every required socle done (today counts once complete).
  fullDaysStreak: number
  principle: Principle
  examenDone: boolean
}

// Epic 23 — La Voie, le Feu: one objective with a deadline, fought through tasks.
export type BattleStatus = 'active' | 'won' | 'abandoned'
export type BattlePace = 'ahead' | 'on_track' | 'behind'
export interface Battle {
  id: string
  title: string
  deadline: string // YYYY-MM-DD
  status: BattleStatus
  daysLeft: number
  tasksTotal: number
  tasksDone: number
  progress: number // 0..1, steps done
  elapsed: number // 0..1, time gone
  pace: BattlePace | null
  tasks: Task[]
  // Mel, 2026-10-10 — Cap, « Mes projets »: why it matters, the reward.
  why: string | null
  reward: string | null
  createdAt: string
  finishedAt: string | null
}

// Epic 24 — La Voie, le Vent: what Mel learnt from other schools.
export interface VentSchool {
  name: string
  personId: string | null
  count: number
  lastAt: string
}
export interface Vent {
  weekCount: number
  schools: VentSchool[]
  recent: Card[]
}

// Epic 25 — La Voie, le Vide: the monthly retreat and what to let go.
export interface RetreatStats {
  month: string // YYYY-MM
  socles: Array<{ name: string; done: number; days: number }>
  fullDays: number
  examens: number
  learnings: number
  workouts: number
  battles: Array<{ title: string; status: BattleStatus; deadline: string; tasksDone: number; tasksTotal: number }>
  ventLessons: number
  schools: string[]
}
export interface Retreat {
  id: string
  month: string
  title: string
  earth: string
  water: string
  fire: string
  wind: string
  void: string
  letGo: string
  intention: string
  stats: RetreatStats
  createdAt: string
}
export type PruneAction = 'keep' | 'archive' | 'done' | 'delete'
export interface PruneItem {
  type: 'socle' | 'task'
  id: string
  title: string
  reason: string
}
export interface Void {
  retreat: Retreat | null
  prune: PruneItem[]
}
