import type { ExerciseTrackingType, Frequency, MealType } from './enums'
import type { CalendarKind, EventAutoRule, EventRecurrence } from './calendar'
import type {
  Event,
  EventCategory,
  Exercise,
  Habit,
  HabitLog,
  MealEntry,
  MentionEntryType,
  Note,
  NutritionTargets,
  TaskOrigin,
  PersonalInfo,
  PersonLink,
  WeightLog,
  WorkoutSet,
} from './entities'

export type ApiResponse<T> =
  | { data: T; error: null }
  | { data: null; error: ApiError }

export interface ApiError {
  code: string
  message: string
  statusCode: number
}

// Auth DTOs
export interface LoginRequest {
  email: string
  password: string
}
export interface LoginResponse {
  accessToken: string
  user: { id: string; email: string }
}
export interface RefreshResponse {
  accessToken: string
}

// User profile / preferences DTOs
export interface UserProfile {
  id: string
  email: string
  nutritionTargets: NutritionTargets | null
  personalInfo: PersonalInfo | null
}
// Mel, 2026-12-03 — `from`: the phone's day the goal starts (its own date,
// as the change may wait offline); missing, the server's today.
export type UpdateNutritionTargetsRequest = NutritionTargets & { from?: string }
// Partial — the personal-info form is filled in over time (e.g. height once,
// a weight goal later), unlike nutritionTargets which is always set as one
// complete block.
export type UpdatePersonalInfoRequest = Partial<PersonalInfo>

// Weight history DTOs
export interface LogWeightRequest {
  date: string
  weightKg: number
  waistCm?: number | null
  // Same offline/online dedup key as CreateNoteRequest.idempotencyKey.
  idempotencyKey?: string
}

export interface UpdateWeightLogRequest {
  date: string
  weightKg: number
  waistCm?: number | null
}

// Notes DTOs
export interface CreateNoteRequest {
  content: string
  // Optional client-generated key (mobile's offline record id, generated
  // before the online attempt — see apps/mobile/src/hooks/useNotes.ts) that
  // lets the classic "online-first" create route share the same idempotency
  // ledger as `/sync` (Story 10.2). Closes the online-first/offline-fallback
  // duplicate-create risk documented in deferred-work.md (Epic 10 review).
  idempotencyKey?: string
}
export interface UpdateNoteRequest {
  content: string
}

// Dreams DTOs
export interface CreateDreamRequest {
  title?: string | null
  narrative?: string | null
  emotions?: string[]
  symbols?: string[]
  clarityRating?: number | null
  idempotencyKey?: string
}

// Habits DTOs
export interface CreateHabitRequest {
  name: string
  icon: string
  colour: string
  frequency: Frequency
}
export interface LogHabitRequest {
  completed: boolean
  date: string
  idempotencyKey?: string
}

// Nutrition DTOs
export interface CreateMealEntryRequest {
  date: string
  mealType: MealType
  food: string
  calories: number
  protein: number
  carbs: number
  fat: number
  quantity: number
  unit: string
  // Mel, 2026-10-05: from a photo, estimated by the AI.
  estimated?: boolean
  // Mel, 2026-11-30: "HH:mm", when it was eaten.
  time?: string
  idempotencyKey?: string
}
export interface UpdateMealEntryRequest {
  date: string
  mealType: MealType
  food: string
  calories: number
  protein: number
  carbs: number
  fat: number
  quantity: number
  unit: string
  time?: string
}
export interface NutritionLogResponse {
  entries: MealEntry[]
  totals: { calories: number; protein: number; carbs: number; fat: number }
}
export interface IngredientResult {
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  // 'ciqual': a generic raw food (ANSES table), listed first; absent or
  // 'openfoodfacts': a packaged product.
  source?: 'ciqual' | 'openfoodfacts'
  // Mel, 2026-11-12: a packaged product's own serving (Open Food Facts) —
  // one of it: « barre », 21.5 g. See food-portions.ts.
  servingLabel?: string
  servingGrams?: number
  // A product's barcode: its serving is read from its own page when it's
  // picked (Open Food Facts' search doesn't give it).
  code?: string
  // Mel, 2026-11-25 (« les produits bruts avant les produits transformés »):
  // a packaged product's NOVA group (1 unprocessed … 4 ultra-processed), and
  // a generic food that is raw — the search lists the raw ones first.
  nova?: number
  raw?: boolean
}
// Mel, 2026-09-29 — a food kept in favorites; values per 100 g.
export interface FavoriteFood extends IngredientResult {
  id: string
}
export type SaveFavoriteFoodRequest = IngredientResult
export interface IngredientSearchResponse {
  results: IngredientResult[]
}

// Workout DTOs
export interface CreateWorkoutRequest {
  date: string
  name: string
  startedAt?: string
}
// Metrics allowed per exercise trackingType: apps/api/src/lib/workout-set-rules.ts.
export interface WorkoutSetInput {
  // Full-tree PUT: a known id updates that row in place (keeps phone
  // references and sync intact); absent = new row.
  id?: string
  reps?: number | null
  weightKg?: number | null
  durationSec?: number | null
  distanceM?: number | null
  elevationM?: number | null
  rpe?: number | null
  holdSec?: number | null
  completedAt?: string | null
}
export interface WorkoutExerciseInput {
  id?: string
  exerciseId: string
  note?: string | null
  section?: string | null
  sets: WorkoutSetInput[]
}
export interface UpdateWorkoutRequest {
  name?: string
  date?: string
  startedAt?: string | null
  endedAt?: string | null
  note?: string | null
  perceivedEffort?: number | null
  soreness?: number | null
  sorenessNote?: string | null
  // When present, REPLACES the whole exercise/set tree server-side
  // (positions = array order) — always send the complete tree.
  exercises?: WorkoutExerciseInput[]
  // The `updatedAt` the client last read (WorkoutLog.updatedAt, ISO 8601) —
  // turns the write into an optimistic-concurrency check server-side
  // (workout-service.ts::update). Optional: omitting it keeps the
  // unconditional-update behavior.
  expectedUpdatedAt?: string
}

// Exercise catalog DTOs
export interface CreateExerciseRequest {
  name: string
  trackingType: ExerciseTrackingType
  restSeconds?: number | null
}
export interface UpdateExerciseRequest {
  name?: string
  // Rejected with 409 EXERCISE_IN_USE once any workout references the exercise.
  trackingType?: ExerciseTrackingType
  restSeconds?: number | null
  archived?: boolean
}

// Event DTOs
export interface CreateEventRequest {
  title: string
  date: string
  startTime?: string | null
  endTime?: string | null
  description?: string | null
  allDay?: boolean
  idempotencyKey?: string
  kind?: CalendarKind
  endDate?: string | null
  recurrence?: EventRecurrence | null
  recurrenceDays?: number[]
  recurrenceUntil?: string | null
  priority?: number
  autoRule?: EventAutoRule | null
  remindDaysBefore?: number | null
  categoryId?: string | null
  place?: string | null
}
export interface UpdateEventRequest {
  title?: string
  date?: string
  startTime?: string | null
  endTime?: string | null
  description?: string | null
  allDay?: boolean
  kind?: CalendarKind
  endDate?: string | null
  recurrence?: EventRecurrence | null
  recurrenceDays?: number[]
  recurrenceUntil?: string | null
  priority?: number
  autoRule?: EventAutoRule | null
  remindDaysBefore?: number | null
  categoryId?: string | null
  place?: string | null
}

// Mel, 2026-09-27 — GET /calendar: the stored rules overlapping a range (the
// phone expands them, calendar.ts), which occurrences are done, and what the
// calendar shows without being an event (birthdays, the Feu deadline).
export interface CalendarRangeResponse {
  events: Event[]
  categories: EventCategory[]
  // Occurrence keys ("<eventId>:<YYYY-MM-DD>") done, and how.
  completions: Array<{ key: string; source: 'manual' | 'auto' }>
  // People's birthdays ("MM-DD"), shown every year.
  birthdays: Array<{ personId: string; name: string; birthday: string }>
  // The battle under way, if its deadline falls in the range.
  battle: { id: string; title: string; deadline: string } | null
  // Mel, 2026-10-10 — Cap: every project whose deadline falls in the range
  // (absent from an older PC: `battle` alone).
  battles?: Array<{ id: string; title: string; deadline: string }>
}

// People DTOs
export interface CreatePersonRequest {
  name: string
  photoUrl?: string | null
  relationType?: string | null
  note?: string | null
  links?: PersonLink[]
  idempotencyKey?: string
}
export type UpdatePersonRequest = Omit<CreatePersonRequest, 'idempotencyKey'>

// Mention DTOs
export interface CreateMentionRequest {
  personId: string
  entryType: MentionEntryType
  entryId: string
  idempotencyKey?: string
}

// Dashboard DTO
export interface DashboardSummary {
  habits: { pending: Habit[]; completedToday: number; totalToday: number }
  events: { today: Event[]; upcoming: Event[] }
  notes: { recent: Note[] }
  nutrition: {
    totalCalories: number
    targets: NutritionTargets | null
    macros: { protein: number; carbs: number; fat: number }
  }
  streaks: { active: Array<{ habit: Habit; streak: number }> }
  // Epic 12: sessions on the requested day with at least one completed set.
  workouts: { today: DashboardWorkout[] }
}

export interface DashboardWorkout {
  id: string
  name: string
  exerciseCount: number
  completedSetCount: number
}

// Exercise progression (FR-31). One metric per trackingType; for
// BEST_PACE_SEC_PER_KM lower is better, for the others higher is better.
export type ProgressMetric = 'E1RM_KG' | 'MAX_REPS' | 'MAX_DURATION_SEC' | 'BEST_PACE_SEC_PER_KM'

export interface ProgressPoint {
  workoutId: string
  date: string
  value: number
  bestSet: WorkoutSet
}

export interface ExerciseProgress {
  exercise: Exercise
  metric: ProgressMetric
  points: ProgressPoint[]
}

// HabitLog re-export for convenience
export type { HabitLog }

// WeightLog re-export for convenience
export type { WeightLog }

// Search DTO — lexical full-text search (Postgres tsvector/GIN), distinct
// from the Graph's embedding-based similarity search below.
export interface SearchResult {
  id: string
  type: 'note' | 'dream'
  // Dream's own title, if set — Note has no title concept, always null.
  label: string | null
  // ts_headline-highlighted excerpt — matched terms are wrapped in `\x01`
  // (start) / `\x02` (end) sentinel bytes, NOT literal HTML tags. Split on
  // these two bytes and render each segment as plain (escaped) text with a
  // `<mark>` around the matched ones — never render this raw via
  // `v-html`/`dangerouslySetInnerHTML`, the surrounding text is the user's
  // own note/dream content and isn't HTML-safe.
  snippet: string
  createdAt: string
}

// Chat/RAG DTOs
export type ChatQueryStatus = 'pending' | 'completed' | 'failed'
export interface ChatSource {
  id: string
  type: 'note' | 'dream'
  label: string
  score: number
}
export interface ChatQuery {
  id: string
  question: string
  answer: string | null
  sources: ChatSource[] | null
  status: ChatQueryStatus
  error: string | null
  createdAt: string
  updatedAt: string
}
export interface CreateChatQueryRequest {
  question: string
}

// Graph DTO
export interface GraphNode {
  id: string
  type: 'note' | 'dream'
  userId: string
  label: string
  createdAt: string
}
export interface GraphEdge {
  source: string
  target: string
  score: number
  computedAt: string
}
export interface GraphNodesResponse {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

// Story 13.1 — watch activity (from Health Connect) and energy balance.
export interface DailyActivityInput {
  date: string
  steps?: number | null
  activeKcal?: number | null
  totalKcal?: number | null
  restingHeartRate?: number | null
  sleepMinutes?: number | null
  // Mel, 2026-09-30 — the rest of what the watch publishes.
  distanceM?: number | null
  elevationM?: number | null
  // The night's stages (the night ending that morning).
  deepSleepMinutes?: number | null
  remSleepMinutes?: number | null
  lightSleepMinutes?: number | null
  awakeMinutes?: number | null
  // Blood oxygen during that night, in %.
  spo2Avg?: number | null
  spo2Min?: number | null
}

// Mel, 2026-09-30 — a workout the watch recorded (a walk, a run…), its
// Health Connect id as id. `linkedWorkoutId`: the NEXUS session it covers
// (the same effort, counted once).
export type WatchSessionKind = 'walk' | 'run' | 'bike' | 'hike' | 'swim' | 'other'
export interface RoutePoint {
  lat: number
  lng: number
  // Metres above sea level, when the watch gives it.
  alt?: number
}
export interface WatchSession {
  id: string
  date: string
  startAt: string
  endAt: string
  kind: WatchSessionKind
  exerciseType: number
  title: string | null
  source: string | null
  avgHeartRate: number | null
  maxHeartRate: number | null
  distanceM: number | null
  elevationM: number | null
  activeKcal: number | null
  steps: number | null
  linkedWorkoutId: string | null
  // Simplified (a few hundred points at most); null until read.
  route: RoutePoint[] | null
  updatedAt: string
}
export type WatchSessionInput = Omit<WatchSession, 'updatedAt'>
export interface PutDailyActivityRequest {
  days: DailyActivityInput[]
  // Scale weigh-ins read from Health Connect (never duplicate a manual one).
  weights?: Array<{ date: string; weightKg: number }>
  // The watch's heart rate during each finished session (weighs its calories).
  workouts?: Array<{ workoutId: string; avgHeartRate: number; maxHeartRate: number }>
  // The watch's own workouts (a route is sent once read; absent keeps it).
  sessions?: WatchSessionInput[]
}
// What NEXUS stored for one day (GET /activity/daily).
export interface DailyActivityRow {
  date: string
  steps: number | null
  activeKcal: number | null
  totalKcal: number | null
  restingHeartRate: number | null
  sleepMinutes: number | null
  distanceM: number | null
  elevationM: number | null
  deepSleepMinutes: number | null
  remSleepMinutes: number | null
  lightSleepMinutes: number | null
  awakeMinutes: number | null
  spo2Avg: number | null
  spo2Min: number | null
  updatedAt: string
}
export interface EnergyDay {
  date: string
  intakeKcal: number | null
  bmrKcal: number
  activityKcal: number
  // 'steps': the steps' walking cost plus the workouts they don't cover.
  activitySource: 'steps' | 'workouts' | 'none'
  // The watch's own activity figure — shown for reference, never counted
  // (it ran 3–5× the walking cost, 2026-09-27); null without one.
  watchKcal: number | null
  tdeeKcal: number
  measuredWeightKg: number | null
  trendWeightKg: number
  estimatedWeightKg: number
  projected: boolean
  // Today, still being logged: never projected, no balance yet.
  partial: boolean
  // Mel, 2026-10-04: a half-logged day, left out of the calculations.
  incomplete: boolean
  steps: number | null
  sleepMinutes: number | null
  restingHeartRate: number | null
}
export interface EnergyEstimateResponse {
  // Profile fields or data still needed ('sex' alone still estimates, with
  // an average formula).
  missing: Array<'heightCm' | 'dateOfBirth' | 'sex' | 'weighIn'>
  days: EnergyDay[]
  calibration: {
    factor: number
    basis: 'weigh-ins' | 'formula'
    learnedTdeeKcal: number | null
    reason: string | null
    // What the estimated weight runs on (2026-10-10); absent from an older PC.
    projectionFactor?: number
    // The pace the weigh-ins draw, kg per week (null with too few).
    weeklyChangeKg?: number | null
  } | null
}

// Epic 14 — recipes (values per 100 g for each ingredient).
export interface RecipeIngredient {
  name: string
  grams: number
  calories: number
  protein: number
  carbs: number
  fat: number
}
export interface Recipe {
  id: string
  name: string
  portions: number
  favorite: boolean
  lastUsedAt: string
  // Days left before a non-favorite recipe is deleted (null for favorites).
  expiresInDays: number | null
  ingredients: RecipeIngredient[]
  // Per portion, computed.
  perPortion: { calories: number; protein: number; carbs: number; fat: number }
}
export interface SaveRecipeRequest {
  name: string
  portions: number
  favorite?: boolean
  ingredients: RecipeIngredient[]
}
export interface LogRecipeRequest {
  date: string
  mealType: MealType
  portions: number
  // One per portions-sheet opening: a retried log returns the same entry.
  idempotencyKey?: string
}

// Epic 17 — Mémoire requests
export interface SaveTaskRequest {
  title: string
  dueDate?: string | null
  dueTime?: string | null
  done?: boolean
  battleId?: string | null
  // The examen's plan (2026-10-10); absent = as it is.
  origin?: TaskOrigin
  // A project's step's place (2026-10-10); absent = as it is.
  position?: number | null
}
export interface SavePlaceRequest {
  name: string
  address?: string | null
  note?: string | null
}
export interface CreateFactRequest {
  personId?: string
  placeId?: string
  text: string
}
export interface UpdateFactRequest {
  text: string
}
export interface SaveCardRequest {
  kind: 'notion' | 'stumble'
  title: string
  body: string
  problem?: string | null
  fix?: string | null
  project?: string | null
  context?: 'school' | 'work' | null
  // Epic 24 (Vent): absent = unchanged.
  source?: string | null
}

// Epic 18 — requests
export interface SaveApplicationRequest {
  company: string
  role?: string | null
  status: 'applied' | 'interview' | 'offer' | 'rejected'
  appliedAt?: string | null
  notes?: string | null
}
export interface AddInterviewRequest {
  date?: string | null
  notes?: string | null
}

// Mel, 2026-09-26 — the week at a glance in Nutrition (MyFitnessPal-like).
export interface NutritionDaySummary {
  date: string
  calories: number
  protein: number
  carbs: number
  fat: number
}


// Mel, 2026-09-28 — the evening tech lesson and the Sunday quiz.
export type ConceptStage = 'learning' | 'validated' | 'acquired'
export type LessonLang = 'en' | 'fr'

// A tappable term: its name in three languages and a short definition.
export interface TechTermEntry {
  key: string
  en: string
  fr: string
  es: string
  definitionEn: string
  definitionFr: string
}

export interface TechLessonText {
  title: string
  // Paragraphs split by blank lines, "## " headings, `code`, and terms
  // marked [[shown text|term key]].
  body: string
  // Mel, 2026-09-30 — what is shown first: a dictionary-style definition
  // (absent on a lesson not yet given one: the body stands in).
  summary?: string
}

// Mel, 2026-09-30 — the evening tag: already known (acquired, and a new
// concept follows), a little, or not at all (it comes back sooner).
export type Familiarity = 'known' | 'some' | 'new'

// An evening QCM question, checked on the phone (so its answer comes along);
// never the one Sunday's quiz asks.
export interface TechEveningQuestion {
  id: string
  answerIndex: number
  en: { question: string; choices: string[] }
  fr: { question: string; choices: string[] }
}

// Mel, 2026-10-05 — a few lines of real code (or, beyond NEXUS, an example
// written for the lesson), explained a chunk at a time for someone who may
// not know the language.
export interface TechLessonCodeStep {
  code: string
  en: string
  fr: string
}

export interface TechLessonCode {
  // The repo file the lines come from; null for an example (never presented
  // as NEXUS code).
  file: string | null
  language: string
  steps: TechLessonCodeStep[]
}

export interface TechLesson {
  id: string
  conceptId: string
  conceptTitle: string
  // 'nexus', or a topic of the month's id.
  topicId: string
  topicTitle: string
  domain: string
  level: number
  date: string
  readAt: string | null
  readingMinutes: number
  en: TechLessonText
  fr: TechLessonText
  terms: TechTermEntry[]
  evening: TechEveningQuestion[]
  familiarity: Familiarity | null
  eveningScore: { right: number; total: number } | null
  // Absent on a copy saved before 2026-10-05, null when none was written.
  code?: TechLessonCode | null
}

export interface TechLessonSummary {
  id: string
  conceptId: string
  conceptTitle: string
  date: string
  level: number
  readAt: string | null
  title: string
  familiarity: Familiarity | null
}

// A quiz question as the phone sees it: never the expected answer.
export interface TechQuizQuestion {
  id: string
  conceptId: string
  type: 'choice' | 'open'
  en: { question: string; choices?: string[] }
  fr: { question: string; choices?: string[] }
}

export interface TechQuizResult {
  questionId: string
  lang: LessonLang
  answer: string
  correct: boolean
  // Why, in the language of the question.
  feedback: string
}

export interface TechQuiz {
  id: string
  // Sunday's, the 1st of the month's (with past topics), or a mock interview.
  kind: 'weekly' | 'monthly' | 'interview'
  periodStart: string
  completedAt: string | null
  questions: TechQuizQuestion[]
  results: TechQuizResult[] | null
}

export interface TechQuizAnswer {
  questionId: string
  lang: LessonLang
  choiceIndex?: number | undefined
  text?: string | undefined
}

export interface LearningToday {
  // Today's first lesson not finished yet, else the latest one.
  lesson: TechLesson | null
  isToday: boolean
  // Today's lessons not written yet (two a day since 2026-10-02); optional
  // for a saved copy from before.
  remainingToday?: number
  quiz: { id: string; questionCount: number; completed: boolean } | null
  progress: Record<ConceptStage, number> & { total: number }
  // Mel, 2026-10-05 — the lessons already written for the days ahead, kept
  // on the phone so a day away from the PC still has its lessons.
  upcoming?: TechLesson[]
}

// Mel, 2026-09-28 — the Savoir tab: every topic, its concepts by difficulty,
// their stage and lessons (all readable offline).
export interface LearningLibraryConcept {
  id: string
  title: string
  domain: string
  level: number
  stage: ConceptStage | null
  nextReviewAt: string | null
  lessons: TechLessonSummary[]
}

export interface LearningLibraryTopic {
  id: string
  title: string
  // "YYYY-MM" for a topic of the month; null for NEXUS.
  month: string | null
  concepts: LearningLibraryConcept[]
}

export interface LearningLibrary {
  // Share of NEXUS concepts at least validated; topics of the month unlock at 0.75.
  mastery: number
  unlocked: boolean
  topics: LearningLibraryTopic[]
}

export interface LearningTopics {
  mastery: number
  unlocked: boolean
  // This month's topic, once chosen.
  current: { id: string; title: string; month: string } | null
  // Ideas to pick from (Mel chooses; anything else can be typed).
  suggestions: string[]
}

export interface AskNexusAnswer {
  answer: string
  // The repo files the answer rests on.
  sources: string[]
}

export interface LearningCoverage {
  // Share of NEXUS's source files explained by at least one concept.
  share: number
  areas: Array<{ area: string; total: number; covered: number; uncovered: string[] }>
}

// Mel, 2026-10-04 — the Sunday review: each recent week's weight change as
// the calories predicted it vs as the scale saw it, and what a steady gap
// suggests (Mel decides; nothing changes alone).
export interface WeightReviewWeek {
  // Monday.
  weekStart: string
  // Days with their meals fully logged (half-logged days left out).
  loggedDays: number
  // kg over the week; null when the week can't say (too few meals or weigh-ins).
  predictedKg: number | null
  observedKg: number | null
  // (predicted − observed) in kcal a day: positive, Mel burns more than
  // counted; negative, less (or meals are missing).
  gapKcalPerDay: number | null
  // The week's mean activity cost (steps, workouts), kcal a day.
  activityKcal: number
}

export type WeightReviewFinding = 'not-enough-data' | 'none' | 'metabolism' | 'activity' | 'logging'

export interface WeightReview {
  id: string
  // The Sunday it covers up to.
  weekEnd: string
  createdAt: string
  weeks: WeightReviewWeek[]
  finding: WeightReviewFinding
  // Over the weeks that agree.
  meanGapKcalPerDay: number | null
  // A new resting metabolism, for a 'metabolism' finding.
  proposal: { kind: 'bmr'; fromKcal: number; toKcal: number } | null
  // The AI's words (or a plain fallback when it can't answer).
  summary: string
  decision: 'applied' | 'dismissed' | null
}
