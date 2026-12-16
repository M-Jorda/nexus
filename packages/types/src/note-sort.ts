import type { ApplicationStatus } from './entities'
import { personalize, promptName } from './prompt-name'

// Mel, 2026-10-12 — « hors-ligne du serveur, Gemini peut tout faire »: the
// sort of a note — its instructions, its answer's shape, the checks on that
// answer, its dates and names — shared by the PC (apps/api sort-service.ts,
// Claude first) and the phone (apps/mobile src/ai/sort-here.ts, Gemini when
// the PC is away), so both file a note the same way. Only the writing to
// each side's database differs. Pure: no zod, no Intl (the phone's engine),
// Paris time from the EU rule.

export const SORT_MAX = {
  tasks: 10,
  events: 5,
  personFacts: 20,
  birthdays: 5,
  places: 5,
  placeFacts: 10,
  cards: 5,
  applications: 3,
  notions: 5,
  recipes: 2,
  ingredients: 30,
}
export const SORT_MIN_CONTENT_LENGTH = 3
// "dans X minutes" up to 30 days.
const MAX_IN_MINUTES = 30 * 24 * 60

export const SORT_INSTRUCTION = `Tu tries les notes personnelles de Mel, souvent dictées en marchant, pour son application NEXUS. Mel est l'auteur : « je », « moi », « me » désignent Mel — ne crée jamais de personne pour lui.
Extrais UNIQUEMENT ce qui est dit explicitement, sans rien inventer. Si rien ne correspond à une catégorie, renvoie une liste vide.
- tasks : ce que Mel doit faire. Titre court à l'infinitif, dans la langue de la note (« Envoyer le CV à Acme »). dueDate au format AAAA-MM-JJ : recopie-la depuis le calendrier fourni (« demain », « jeudi » = le prochain jeudi). Si Mel dit « avant X », mets dueDate = la date de X elle-même et before = true (le rappel sera placé la veille) ; sinon before = false. dueTime au format HH:MM seulement si une heure est dite. Sinon null. Si Mel dit « dans X minutes » ou « dans X heures », mets inMinutes = ce délai en minutes (« dans 5 min » → 5, « dans 2 heures » → 120) et laisse dueDate et dueTime à null : l'heure sera calculée.
- events : ce qui A LIEU à une date, à mettre au calendrier — une soirée, un dîner, un repas, une fête, un salon, un festival, un concert, un rendez-vous, un voyage, ou tout ce que Mel demande d'« ajouter au calendrier ». Ce n'est PAS une tâche : « dîner chez Alex vendredi » est un événement, « réserver le restaurant » est une tâche ; ne mets jamais la même chose dans les deux. title : court, en français, sans la date (« Dîner au Bistrot chez Alex et Sam », « Festival Tech au FYCMA »). date au format AAAA-MM-JJ, recopiée depuis le calendrier fourni (« vendredi » = le prochain vendredi, « le 7 novembre » = la prochaine fois que ce jour arrive). startTime et endTime au format HH:MM seulement si une heure est dite, sinon null. endDate (AAAA-MM-JJ) seulement si l'événement dure plusieurs jours, sinon null. place : le lieu s'il est dit, sinon null. Sans date déductible, ce n'est pas un événement.
- personFacts : un fait sur une personne nommée (pas Mel). person = le nom tel que dit, sans @. fact = une phrase courte à la troisième personne, sans répéter le nom (« Part à Lyon en mars »).
- birthdays : un anniversaire explicite, birthday au format MM-JJ.
- places : un lieu qui compte pour Mel (restaurant, café, salle, magasin, adresse d'un proche) — pas une ville citée en passant. facts = phrases courtes sur ce lieu.
- cards : quelque chose que Mel a appris → kind "notion" (title court, body de 1 à 3 phrases réécrites, claires). source : d'où vient la notion si Mel le dit (le titre d'un livre, d'une vidéo, d'un article, ou le prénom de la personne — court), sinon null. Un problème de code rencontré → kind "stumble" : problem, fix (la solution si elle est dite, sinon null), project si nommé, context "school" (école, correction, projet d'étude) ou "work" (travail, boulot) sinon null — context vaut aussi pour une notion apprise à l'école ou au travail.
- applications : une candidature à un emploi ou un stage. company (l'entreprise), role si dit, status : "applied" (postulé), "interview" (entretien passé ou prévu), "offer" (offre reçue), "rejected" (refus) — null si rien n'est dit. interviewDate (AAAA-MM-JJ, recopiée du calendrier) si un entretien est daté. notes : une phrase courte si utile. stumbledNotions : les notions sur lesquelles Mel a bloqué pendant un entretien (title court, body de 1 à 2 phrases). Ne les mets pas aussi dans cards.
- recipes : une recette décrite (ingrédients et quantités). name, portions (nombre de parts si dit, sinon null), ingredients : name (l'aliment générique en français, ex. « farine de blé », « œuf ») et grams (convertis en grammes : 1 œuf ≈ 55 g, 1 c. à soupe ≈ 15 g, 1 c. à café ≈ 5 g, 1 verre ≈ 200 g).
Écris tout dans la langue dans laquelle la note est écrite (une note dictée en anglais ou en espagnol donne des tâches, faits et fiches en anglais ou en espagnol), de façon concise — sauf le nom des ingrédients, toujours en français.`

const str = { type: 'STRING' }
const nullableStr = { type: 'STRING', nullable: true }

export const SORT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tasks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: str,
          dueDate: nullableStr,
          dueTime: nullableStr,
          before: { type: 'BOOLEAN', nullable: true },
          inMinutes: { type: 'INTEGER', nullable: true },
          // Mel, 2026-10-10 — Cap: the exact name of the project it serves.
          battle: { type: 'STRING', nullable: true },
        },
        required: ['title'],
      },
    },
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: str,
          date: str,
          startTime: nullableStr,
          endTime: nullableStr,
          endDate: nullableStr,
          place: nullableStr,
        },
        required: ['title', 'date'],
      },
    },
    personFacts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { person: str, fact: str },
        required: ['person', 'fact'],
      },
    },
    birthdays: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { person: str, birthday: str },
        required: ['person', 'birthday'],
      },
    },
    places: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: str, address: nullableStr, facts: { type: 'ARRAY', items: str } },
        required: ['name', 'facts'],
      },
    },
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['notion', 'stumble'] },
          title: str,
          body: str,
          problem: nullableStr,
          fix: nullableStr,
          project: nullableStr,
          context: { type: 'STRING', enum: ['school', 'work'], nullable: true },
          socle: nullableStr,
          source: nullableStr,
        },
        required: ['kind', 'title', 'body'],
      },
    },
    applications: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          company: str,
          role: nullableStr,
          status: {
            type: 'STRING',
            enum: ['applied', 'interview', 'offer', 'rejected'],
            nullable: true,
          },
          interviewDate: nullableStr,
          notes: nullableStr,
          stumbledNotions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { title: str, body: str },
              required: ['title', 'body'],
            },
          },
        },
        required: ['company'],
      },
    },
    recipes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: str,
          portions: { type: 'INTEGER', nullable: true },
          ingredients: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { name: str, grams: { type: 'NUMBER' } },
              required: ['name', 'grams'],
            },
          },
        },
        required: ['name', 'ingredients'],
      },
    },
  },
  required: ['tasks', 'events', 'personFacts', 'birthdays', 'places', 'cards', 'applications', 'recipes'],
}

// ── Validation: item by item, so one malformed item never costs the rest ──

// Mel, 2026-09-25: a fact came back as "Lieu o\u0099 va Noah" — the model
// emitted an invisible C1 control character instead of "ù". Such characters
// never belong in Mel's text (C0 except tab/newline, DEL, C1).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g

export function hasControlChars(value: unknown): boolean {
  if (typeof value === 'string') {
    return new RegExp(CONTROL_CHARS.source).test(value)
  }
  if (Array.isArray(value)) {
    return value.some(hasControlChars)
  }
  if (value && typeof value === 'object') {
    return Object.values(value).some(hasControlChars)
  }
  return false
}

// A value the item can't have: the whole item is dropped (as a zod failure was).
class Invalid extends Error {}
function fail(): never {
  throw new Invalid()
}

const clean = (value: string) => value.replace(CONTROL_CHARS, '')

// Required text: cleaned, trimmed, 1..max characters (longer drops the item).
function shortText(value: unknown, max: number): string {
  if (typeof value !== 'string') fail()
  const text = clean(value).trim()
  if (text.length < 1 || text.length > max) fail()
  return text
}

// Optional text: null/absent or empty → null; too long or not text drops the item.
function nullableShort(value: unknown, max: number): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') fail()
  const text = clean(value).trim()
  if (text.length > max) fail()
  return text ? text : null
}

// A regex-only check accepts "2026-02-30" — the date must survive a round-trip.
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number) as [number, number, number]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

// An impossible date/time degrades to "none", it doesn't drop the item.
const dateOrNull = (value: unknown) => (isCalendarDate(value) ? value : null)
const timeOrNull = (value: unknown) => (isClockTime(value) ? value : null)

// One of the values, null/absent → null; anything else drops the item.
function oneOrNull<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (value === null || value === undefined) return null
  if (!allowed.includes(value as T)) fail()
  return value as T
}

// A list that may be absent (→ empty); present but not a list drops the item.
function listOrEmpty(value: unknown): unknown[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail()
  return value
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail()
  return value as Record<string, unknown>
}

function items<T>(raw: unknown, parse: (item: Record<string, unknown>) => T, max: number): T[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const parsed: T[] = []
  for (const item of raw) {
    try {
      parsed.push(parse(record(item)))
    } catch (err) {
      if (!(err instanceof Invalid)) throw err
    }
  }
  return parsed.slice(0, max)
}

export interface SortTask {
  title: string
  dueDate: string | null
  dueTime: string | null
  // Epic 23 (Feu): a step of a project under way — its exact name (Mel,
  // 2026-10-10: several at once); `true` from an older answer.
  battle: true | string | null
}

export interface SortEvent {
  title: string
  date: string
  startTime: string | null
  endTime: string | null
  endDate: string | null
  place: string | null
}

export interface SortCard {
  kind: 'notion' | 'stumble'
  title: string
  body: string
  problem: string | null
  fix: string | null
  project: string | null
  context: 'school' | 'work' | null
  // Epic 22 (Eau): the socle a notion belongs to (its exact name), if any.
  socle: string | null
  // Epic 24 (Vent): where Mel learnt it (a book, a video, someone).
  source: string | null
}

export interface SortResult {
  tasks: SortTask[]
  events: SortEvent[]
  personFacts: Array<{ person: string; fact: string }>
  birthdays: Array<{ person: string; birthday: string }>
  places: Array<{ name: string; address: string | null; facts: string[] }>
  cards: SortCard[]
  applications: Array<{
    company: string
    role: string | null
    status: ApplicationStatus | null
    interviewDate: string | null
    notes: string | null
    stumbledNotions: Array<{ title: string; body: string }>
  }>
  recipes: Array<{ name: string; portions: number; ingredients: Array<{ name: string; grams: number }> }>
}

function previousDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

const notion = (item: Record<string, unknown>) => ({ title: shortText(item.title, 200), body: shortText(item.body, 2000) })

export function parseSortResult(raw: unknown, noteCreatedAt?: Date): SortResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  // Date arithmetic is not something to trust a language model with: it
  // names the day ("avant jeudi" → before: true) or the delay ("dans 5 min"
  // → inMinutes: 5) and the code computes the date and time (Paris).
  // A time without a date means nothing to a reminder.
  const tasks = items(
    obj.tasks,
    (item) => {
      const title = shortText(item.title, 300)
      const dueDate = dateOrNull(item.dueDate)
      const dueTime = timeOrNull(item.dueTime)
      const before = item.before === true
      const inMinutes =
        Number.isInteger(item.inMinutes) && (item.inMinutes as number) > 0 && (item.inMinutes as number) <= MAX_IN_MINUTES
          ? (item.inMinutes as number)
          : null
      const battle: true | string | null =
        item.battle === true
          ? true
          : typeof item.battle === 'string' && item.battle.trim()
            ? item.battle.trim().slice(0, 200)
            : null
      return { title, dueDate, dueTime, before, inMinutes, battle }
    },
    SORT_MAX.tasks,
  ).map(({ before, inMinutes, ...task }): SortTask => {
    if (inMinutes !== null && noteCreatedAt) {
      // Rounded up to the minute: a reminder must never ring early.
      const at = new Date(Math.ceil((noteCreatedAt.getTime() + inMinutes * 60_000) / 60_000) * 60_000)
      return { ...task, dueDate: parisDate(at), dueTime: parisTime(at) }
    }
    const dueDate = task.dueDate && before ? previousDay(task.dueDate) : task.dueDate
    return { ...task, dueDate, dueTime: dueDate ? task.dueTime : null }
  })
  return {
    tasks,
    // Mel, 2026-10-06 — what takes place on a date (a dinner, a fair): the
    // calendar, not the tasks. No date, no event; an impossible time or end
    // degrades to none.
    events: items(
      obj.events,
      (item): SortEvent => {
        const title = shortText(item.title, 200)
        if (!isCalendarDate(item.date)) fail()
        const date = item.date
        const startTime = timeOrNull(item.startTime)
        const endTime = timeOrNull(item.endTime)
        const endDate = dateOrNull(item.endDate)
        return {
          title,
          date,
          startTime,
          endTime: startTime && endTime && endTime > startTime ? endTime : null,
          endDate: endDate && endDate > date ? endDate : null,
          place: nullableShort(item.place, 200),
        }
      },
      SORT_MAX.events,
    ),
    personFacts: items(
      obj.personFacts,
      (item) => ({ person: shortText(item.person, 100), fact: shortText(item.fact, 1000) }),
      SORT_MAX.personFacts,
    ),
    birthdays: items(
      obj.birthdays,
      (item) => {
        const person = shortText(item.person, 100)
        if (typeof item.birthday !== 'string' || !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(item.birthday)) fail()
        return { person, birthday: item.birthday }
      },
      SORT_MAX.birthdays,
    ),
    places: items(
      obj.places,
      (item) => ({
        name: shortText(item.name, 200),
        address: nullableShort(item.address, 500),
        facts: listOrEmpty(item.facts),
      }),
      SORT_MAX.places,
    ).map((place) => ({
      name: place.name,
      address: place.address,
      facts: place.facts
        .flatMap((fact) => {
          try {
            return [shortText(fact, 1000)]
          } catch {
            return []
          }
        })
        .slice(0, SORT_MAX.placeFacts),
    })),
    cards: items(
      obj.cards,
      (item): SortCard => {
        const kind = oneOrNull(item.kind, ['notion', 'stumble'] as const) ?? fail()
        return {
          kind,
          title: shortText(item.title, 200),
          body: shortText(item.body, 5000),
          problem: nullableShort(item.problem, 5000),
          fix: nullableShort(item.fix, 5000),
          project: nullableShort(item.project, 200),
          context: oneOrNull(item.context, ['school', 'work'] as const),
          socle: nullableShort(item.socle, 100),
          source: nullableShort(item.source, 200),
        }
      },
      SORT_MAX.cards,
    ),
    applications: items(
      obj.applications,
      (item) => ({
        company: shortText(item.company, 200),
        role: nullableShort(item.role, 200),
        status: oneOrNull(item.status, ['applied', 'interview', 'offer', 'rejected'] as const),
        interviewDate: dateOrNull(item.interviewDate),
        notes: nullableShort(item.notes, 1000),
        stumbledNotions: listOrEmpty(item.stumbledNotions),
      }),
      SORT_MAX.applications,
    ).map((application) => ({
      ...application,
      stumbledNotions: items(application.stumbledNotions, notion, SORT_MAX.notions),
    })),
    recipes: items(
      obj.recipes,
      (item) => ({
        name: shortText(item.name, 100),
        portions:
          Number.isInteger(item.portions) && (item.portions as number) >= 1 && (item.portions as number) <= 100
            ? (item.portions as number)
            : 1,
        ingredients: listOrEmpty(item.ingredients),
      }),
      SORT_MAX.recipes,
    )
      .map((recipe) => ({
        ...recipe,
        ingredients: items(
          recipe.ingredients,
          (item) => {
            const name = shortText(item.name, 200)
            const grams = item.grams
            if (typeof grams !== 'number' || !Number.isFinite(grams) || grams <= 0 || grams > 20_000) fail()
            return { name, grams }
          },
          SORT_MAX.ingredients,
        ),
      }))
      .filter((recipe) => recipe.ingredients.length > 0),
  }
}

// ── Name matching (done in code, not by the model) ──

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^@+/, '')
}

// Exact name (accents/case ignored); otherwise a first name that matches
// exactly one existing entry ("Julie" ↔ "Julie Martin", or the reverse).
// Ambiguity → no match (a new card is safer than a fact on the wrong person).
export function matchByName<T extends { id: string; name: string }>(candidates: T[], name: string): T | null {
  const wanted = normalizeName(name)
  const exact = candidates.filter((c) => normalizeName(c.name) === wanted)
  if (exact.length === 1) {
    return exact[0]!
  }
  if (exact.length > 1) {
    return null
  }
  const wantedFirst = wanted.split(' ')[0]!
  const byFirst = candidates.filter((c) => {
    const candidate = normalizeName(c.name)
    const candidateFirst = candidate.split(' ')[0]!
    return (wanted === wantedFirst && candidateFirst === wanted) || (candidate === candidateFirst && wantedFirst === candidate)
  })
  return byFirst.length === 1 ? byFirst[0]! : null
}

// The project a task names (case aside); `true` only when there is one.
export function projectIdOf(projects: ReadonlyArray<{ id: string; title: string }>, named: true | string | null): string | null {
  if (named === true) return projects.length === 1 ? projects[0]!.id : null
  if (!named) return null
  const key = named.toLocaleLowerCase('fr')
  return projects.find((project) => project.title.trim().toLocaleLowerCase('fr') === key)?.id ?? null
}

// ── Paris time, from the EU rule (no Intl: the phone's engine) ──

// CEST (UTC+2) from the last Sunday of March to the last Sunday of October,
// both at 01:00 UTC; CET (UTC+1) otherwise.
function lastSundayUtc(year: number, month: number): number {
  const last = new Date(Date.UTC(year, month + 1, 0))
  return Date.UTC(year, month, last.getUTCDate() - last.getUTCDay(), 1)
}

function parisWall(date: Date): Date {
  const year = date.getUTCFullYear()
  const summer = date.getTime() >= lastSundayUtc(year, 2) && date.getTime() < lastSundayUtc(year, 9)
  return new Date(date.getTime() + (summer ? 2 : 1) * 3_600_000)
}

const pad = (value: number) => String(value).padStart(2, '0')

// The Paris calendar day of an instant, "YYYY-MM-DD".
export function parisDate(date: Date): string {
  return parisWall(date).toISOString().slice(0, 10)
}

// The Paris wall-clock time of an instant, "HH:MM".
export function parisTime(date: Date): string {
  const wall = parisWall(date)
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`
}

// Mel, 2026-10-10 — the day lived ends at 05:00, not midnight.
export const SORT_LIVED_DAY_ENDS_HOUR = 5

export function livedParisDate(date: Date): string {
  return parisDate(new Date(date.getTime() - SORT_LIVED_DAY_ENDS_HOUR * 3_600_000))
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const WEEKDAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

const dayOf = (key: string) => new Date(`${key}T00:00:00Z`)

// "lundi 12 octobre" for a day key.
function longDay(key: string): string {
  const day = dayOf(key)
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`
}

// "lundi 12 octobre 2026", in Paris.
function parisLongDate(date: Date): string {
  const key = parisDate(date)
  return `${longDay(key)} ${key.slice(0, 4)}`
}

// "lun. 12 oct." (+ " 10h30").
export function shortDueLabel(dueDate: string, dueTime: string | null): string {
  const day = dayOf(dueDate)
  const label = `${WEEKDAYS_SHORT[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS_SHORT[day.getUTCMonth()]}`
  return dueTime ? `${label} ${dueTime.replace(':', 'h')}` : label
}

// "12 octobre" for "10-12".
export function birthdayLabel(birthday: string): string {
  const [month, day] = birthday.split('-').map(Number) as [number, number]
  return `${day} ${MONTHS[month - 1]}`
}

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  applied: 'candidature envoyée',
  interview: 'entretien',
  offer: 'offre reçue',
  rejected: 'refus',
}

const CALENDAR_DAYS = 14

// The next two weeks spelled out, so the model copies a date instead of
// computing one ("jeudi" → the line that says jeudi). It starts on the day
// lived: before 05:00, "aujourd'hui" is still the evening's day.
function calendar(from: Date): string {
  const start = dayOf(livedParisDate(from))
  return Array.from({ length: CALENDAR_DAYS }, (_, i) => {
    const key = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10)
    const label = i === 0 ? " (aujourd'hui)" : i === 1 ? ' (demain)' : ''
    return `- ${longDay(key)}${label} = ${key}`
  }).join('\n')
}

export function buildSortPrompt(
  content: string,
  createdAt: Date,
  socles: string[] = [],
  battle: string | string[] | null = null,
  name: string | null = null,
): string {
  const projects = (Array.isArray(battle) ? battle : battle ? [battle] : []).filter(Boolean)
  const who = promptName(name)
  const practice =
    (socles.length > 0
      ? `\nSocles de ${who} (pratiques quotidiennes) : ${socles.join(' ; ')}. Une notion apprise pour l'un d'eux → socle = son nom exact, sinon null.\n`
      : '') +
    (projects.length > 0
      ? `\nProjets en cours de ${who} : ${projects.map((title) => `« ${title} »`).join(' ; ')}. Une tâche qui fait avancer l'un d'eux → battle = son nom exact, sinon null.\n`
      : '')
  const lived = livedParisDate(createdAt)
  const night =
    lived === parisDate(createdAt)
      ? ''
      : `\nAvant 5 h, la journée de ${who} n'est pas finie : « aujourd'hui » est encore le ${lived}, « demain » le jour qui suit.`
  return `Date de la note : ${parisLongDate(createdAt)} (${parisDate(createdAt)}), ${parisTime(createdAt)}, heure de Paris.${night}

Calendrier :
${calendar(createdAt)}
${practice}
Note :
${content}`
}

// The instructions, named for the user (prompt-name.ts).
export function sortInstruction(name: string | null): string {
  return personalize(SORT_INSTRUCTION, name)
}

// ── A sort made on the phone (Gemini, the PC away) ──

// The ids the phone gave what it created, so the PC files the same rows
// (sort-service.ts) and the phone's provisional copies become them: by
// index for the lists, by the name said for a new person or place.
export interface SortIds {
  tasks?: string[]
  events?: string[]
  facts?: string[]
  people?: Record<string, string>
  places?: Record<string, string>
  placeFacts?: string[][]
  cards?: string[]
  applications?: string[]
  interviews?: string[]
  notions?: string[][]
  recipes?: string[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuidOrNull = (value: unknown): string | null => (typeof value === 'string' && UUID.test(value) ? value : null)

// Never trusted as sent: only ids, anything else read as none.
export function parseSortIds(raw: unknown): SortIds {
  const obj = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  const list = (value: unknown) => (Array.isArray(value) ? value.map((id) => uuidOrNull(id) ?? '') : [])
  const lists = (value: unknown) => (Array.isArray(value) ? value.map(list) : [])
  const byName = (value: unknown) => {
    const out: Record<string, string> = {}
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [name, id] of Object.entries(value)) {
        const valid = uuidOrNull(id)
        if (valid) out[name] = valid
      }
    }
    return out
  }
  return {
    tasks: list(obj.tasks),
    events: list(obj.events),
    facts: list(obj.facts),
    people: byName(obj.people),
    places: byName(obj.places),
    placeFacts: lists(obj.placeFacts),
    cards: list(obj.cards),
    applications: list(obj.applications),
    interviews: list(obj.interviews),
    notions: lists(obj.notions),
    recipes: list(obj.recipes),
  }
}

// Every id a phone's sort gave (its provisional rows, kept until the note
// reaches the PC).
export function sortIdsList(ids: SortIds): string[] {
  return [
    ...(ids.tasks ?? []),
    ...(ids.events ?? []),
    ...(ids.facts ?? []),
    ...Object.values(ids.people ?? {}),
    ...Object.values(ids.places ?? {}),
    ...(ids.placeFacts ?? []).flat(),
    ...(ids.cards ?? []),
    ...(ids.applications ?? []),
    ...(ids.interviews ?? []),
    ...(ids.notions ?? []).flat(),
    ...(ids.recipes ?? []),
  ].filter(Boolean)
}
