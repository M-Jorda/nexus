import type { FastifyInstance } from 'fastify'
import { Prisma, type PrismaClient } from '@prisma/client'
import type { MealEntry as PrismaMealEntry } from '@prisma/client'
import type { IngredientResult, MealEntry, MealType, NutritionDaySummary, NutritionLogResponse } from '@nexus/types'
import { parseServing } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import { parseEnv } from '../config/env.js'
import type { CreateMealEntryInput, UpdateMealEntryInput } from '../schemas/nutrition-schema.js'
import { createIdempotently } from './idempotency.js'

// Generous but bounded — Open Food Facts is a public third-party API with no
// uptime guarantee; without a ceiling a slow/hung response would stall the
// request handler indefinitely (see whisper-client.ts for the same reasoning).
const OFF_TIMEOUT_MS = 8_000
// Open Food Facts asks every API client to identify itself.
const OFF_HEADERS = { 'User-Agent': 'NEXUS/1.0 (personal self-hosted app)' }

interface OffNutriments {
  'energy-kcal_100g'?: number
  proteins_100g?: number
  carbohydrates_100g?: number
  fat_100g?: number
}
interface OffProduct {
  code?: string
  product_name?: string
  // The product's name in each language, read when its main name is empty.
  product_name_fr?: string
  product_name_es?: string
  product_name_en?: string
  // 1 unprocessed … 4 ultra-processed (the phone lists raw products first).
  nova_group?: number
  nutriments?: OffNutriments
  // Mel, 2026-11-12: the product's own serving (« 2 barres (43 g) », 43).
  serving_size?: string
  serving_quantity?: number | string
}

function toIngredientResult(product: OffProduct): IngredientResult | null {
  if (!product.product_name) {
    return null
  }
  const n = product.nutriments ?? {}
  return {
    name: product.product_name,
    calories: n['energy-kcal_100g'] ?? 0,
    protein: n.proteins_100g ?? 0,
    carbs: n.carbohydrates_100g ?? 0,
    fat: n.fat_100g ?? 0,
    ...servingOf(product),
    ...(product.code ? { code: product.code } : {}),
    ...(product.nova_group ? { nova: product.nova_group } : {}),
  }
}

function servingOf(product: OffProduct): Pick<IngredientResult, 'servingLabel' | 'servingGrams'> {
  const serving = parseServing(product.serving_size, product.serving_quantity)
  if (!serving) return {}
  return { servingGrams: serving.grams, ...(serving.label ? { servingLabel: serving.label } : {}) }
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function parseDateKey(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

export function toApiMealEntry(entry: PrismaMealEntry): MealEntry {
  return {
    ...entry,
    mealType: entry.mealType as MealType,
    date: toDateKey(entry.date),
    createdAt: entry.createdAt.toISOString(),
  }
}

// ARCH-7 / architecture.md "API ↔ Open Food Facts": only this file may call
// Open Food Facts — web and mobile always go through the API proxy below.
const CIQUAL_LIMIT = 15

// Same normalization as CiqualFood.nameKey (lower-case, no accents).
function searchKey(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '')
}

// Generic raw foods (ANSES CIQUAL) matching every word of the query. Ranked:
// name starting with the first word, then that word starting a later part
// ("Pomme de terre" for "terre"), then raw ("cru"/"crue") before cooked or
// processed, then the shortest (most generic) name.
async function searchCiqual(fastify: FastifyInstance, query: string): Promise<IngredientResult[]> {
  return searchCiqualFoods(fastify.prisma, query)
}

// Also used by the AI sort (Story 18.1) to price a dictated recipe — it runs
// in a worker, with a Prisma client but no Fastify instance.
export async function searchCiqualFoods(
  prisma: Pick<PrismaClient, 'ciqualFood'>,
  query: string,
): Promise<IngredientResult[]> {
  const words = searchKey(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return []
  }
  const foods = await prisma.ciqualFood.findMany({
    where: { AND: words.map((word) => ({ nameKey: { contains: word } })) },
    take: 300,
  })
  const first = words[0]!
  const position = (key: string) =>
    key.startsWith(first) ? 0 : new RegExp(`[ ,(]${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(key) ? 1 : 2
  const raw = (key: string) => (/, crue?s?(,|$)/.test(key) ? 0 : 1)
  return foods
    .sort(
      (a, b) =>
        position(a.nameKey) - position(b.nameKey) ||
        raw(a.nameKey) - raw(b.nameKey) ||
        a.name.length - b.name.length,
    )
    .slice(0, CIQUAL_LIMIT)
    .map((food) => ({
      name: food.name,
      calories: food.calories,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      source: 'ciqual' as const,
    }))
}

// Raw foods first (Mel: generic foods before packaged ones), then Open Food
// Facts. An Open Food Facts outage only fails the search when CIQUAL has
// nothing either.
export async function searchIngredients(fastify: FastifyInstance, query: string): Promise<IngredientResult[]> {
  const generic = await searchCiqual(fastify, query)
  try {
    return [...generic, ...(await searchOpenFoodFacts(query))]
  } catch (err) {
    if (generic.length > 0) {
      return generic
    }
    throw err
  }
}

async function searchOpenFoodFacts(query: string): Promise<IngredientResult[]> {
  const searchUrl = parseEnv().NEXUS_OPEN_FOOD_FACTS_SEARCH_URL
  // Mel, 2026-11-25 (« soja texturizada media eco aldi »): searched in French,
  // Spanish and English — a product sold in Spain is named in Spanish only.
  const url = `${searchUrl}/search?q=${encodeURIComponent(query)}&page_size=20&langs=fr,es,en&fields=code,product_name,nova_group,nutriments,serving_size,serving_quantity`

  let res: Response
  try {
    res = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(OFF_TIMEOUT_MS) })
  } catch {
    throw new NexusError('INGREDIENT_SEARCH_FAILED', 502, 'Open Food Facts search failed')
  }
  if (!res.ok) {
    throw new NexusError('INGREDIENT_SEARCH_FAILED', 502, 'Open Food Facts search failed')
  }

  let body: { hits?: OffProduct[] }
  try {
    body = (await res.json()) as { hits?: OffProduct[] }
  } catch {
    throw new NexusError('INGREDIENT_SEARCH_FAILED', 502, 'Open Food Facts returned a malformed response')
  }
  // Mel, 2026-11-25 (« si certains produits n'ont pas de données, on peut ne
  // pas les montrer »): a product without an energy value, even after its page
  // is read, isn't listed — a « 0 kcal » entry in a calorie log misleads.
  const hits = await withNutriments(body.hits ?? [])
  // Every value at 0 is no data either (Mel, 2026-11-25).
  return hits
    .filter((product) => {
      const n = product.nutriments
      return (
        n?.['energy-kcal_100g'] !== undefined &&
        [n['energy-kcal_100g'], n.proteins_100g, n.carbohydrates_100g, n.fat_100g].some(Boolean)
      )
    })
    .map(toIngredientResult)
    .filter((r): r is IngredientResult => r !== null)
    .map((r) => ({ ...r, source: 'openfoodfacts' as const }))
}

// Mel, 2026-11-25 ("only their name, no protein, carbs, fat"): the search
// index lacks `nutriments` for many products — its hits came back named but
// at 0 — and some products' main name is empty (named in Spanish only). What
// they lack is read from the product database, sparing Open Food Facts' rate
// limits (its search routes ~10 calls a minute, and they answer 503 at times;
// its product pages ~100): the products read once are kept (each keystroke's
// search shares most of its products with the last); the others in one call by
// barcode; those that call didn't bring, on their own pages, a few at most. A
// hit as it was when none answers.
const NAME_LANGS = ['fr', 'es', 'en'] as const
const PAGE_FIELDS = ['code', 'nutriments', 'nova_group', 'product_name', ...NAME_LANGS.map((lang) => `product_name_${lang}`)].join(',')
const MAX_PAGES = 8
const MAX_KEPT = 2_000
const kept = new Map<string, OffProduct>()

function keep(product: OffProduct): void {
  if (!product.code) return
  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value as string)
  kept.set(product.code, product)
}

function lacksData(product: OffProduct): boolean {
  return product.nutriments?.['energy-kcal_100g'] === undefined || !product.product_name
}

function filled(hit: OffProduct, page: OffProduct | undefined): OffProduct {
  if (!page) return hit
  const name =
    hit.product_name || page.product_name || NAME_LANGS.map((lang) => page[`product_name_${lang}`]).find(Boolean)
  const nutriments =
    hit.nutriments?.['energy-kcal_100g'] === undefined && page.nutriments?.['energy-kcal_100g'] !== undefined
      ? page.nutriments
      : hit.nutriments
  const nova = hit.nova_group ?? page.nova_group
  return {
    ...hit,
    ...(name ? { product_name: name } : {}),
    ...(nutriments ? { nutriments } : {}),
    ...(nova ? { nova_group: nova } : {}),
  }
}

async function readOff<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(OFF_TIMEOUT_MS) })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

async function withNutriments(hits: OffProduct[]): Promise<OffProduct[]> {
  const baseUrl = parseEnv().NEXUS_OPEN_FOOD_FACTS_BASE_URL
  const missing = [
    ...new Set(hits.filter((hit) => hit.code && lacksData(hit) && !kept.has(hit.code)).map((hit) => hit.code as string)),
  ]
  if (missing.length > 0) {
    const batch = await readOff<{ products?: OffProduct[] }>(
      `${baseUrl}/api/v2/search?code=${missing.map(encodeURIComponent).join(',')}&page_size=${missing.length}&fields=${PAGE_FIELDS}`,
    )
    batch?.products?.forEach(keep)
    const unread = missing.filter((code) => !kept.has(code)).slice(0, MAX_PAGES)
    const pages = await Promise.all(
      unread.map((code) =>
        readOff<{ product?: OffProduct }>(`${baseUrl}/api/v2/product/${encodeURIComponent(code)}.json?fields=${PAGE_FIELDS}`),
      ),
    )
    unread.forEach((code, index) => {
      const product = pages[index]?.product
      if (product) keep({ ...product, code })
    })
  }
  return hits.map((hit) => (hit.code && lacksData(hit) ? filled(hit, kept.get(hit.code)) : hit))
}

// Tests only: the products read are kept across searches.
export function forgetKeptProducts(): void {
  kept.clear()
}

export async function getBarcode(code: string): Promise<IngredientResult> {
  const baseUrl = parseEnv().NEXUS_OPEN_FOOD_FACTS_BASE_URL
  const url = `${baseUrl}/api/v0/product/${encodeURIComponent(code)}.json`

  let res: Response
  try {
    res = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(OFF_TIMEOUT_MS) })
  } catch {
    throw new NexusError('BARCODE_LOOKUP_FAILED', 502, 'Open Food Facts barcode lookup failed')
  }
  if (!res.ok) {
    throw new NexusError('BARCODE_LOOKUP_FAILED', 502, 'Open Food Facts barcode lookup failed')
  }

  let body: { status?: number; product?: OffProduct }
  try {
    body = (await res.json()) as { status?: number; product?: OffProduct }
  } catch {
    throw new NexusError('BARCODE_LOOKUP_FAILED', 502, 'Open Food Facts returned a malformed response')
  }
  const ingredient = body.status === 1 && body.product ? toIngredientResult(body.product) : null
  if (!ingredient) {
    throw new NexusError('BARCODE_NOT_FOUND', 404, 'Barcode not found')
  }
  return ingredient
}

export async function createEntry(
  fastify: FastifyInstance,
  userId: string,
  body: CreateMealEntryInput,
): Promise<MealEntry> {
  return createIdempotently(
    fastify,
    userId,
    'meal_entry',
    body.idempotencyKey,
    body,
    async (entityId) => {
      const existing = await fastify.prisma.mealEntry.findFirst({ where: { id: entityId, userId } })
      return existing ? toApiMealEntry(existing) : null
    },
    async () => {
      const entry = await fastify.prisma.mealEntry.create({
        data: {
          userId,
          date: parseDateKey(body.date),
          mealType: body.mealType,
          food: body.food,
          calories: body.calories,
          protein: body.protein,
          carbs: body.carbs,
          fat: body.fat,
          quantity: body.quantity,
          unit: body.unit,
          estimated: body.estimated ?? false,
          ...(body.time !== undefined ? { time: body.time } : {}),
        },
      })
      return { id: entry.id, entity: toApiMealEntry(entry) }
    },
  )
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

export async function updateEntry(
  fastify: FastifyInstance,
  userId: string,
  entryId: string,
  body: UpdateMealEntryInput,
): Promise<MealEntry> {
  const existing = await fastify.prisma.mealEntry.findFirst({ where: { id: entryId, userId } })
  if (!existing) {
    throw new NexusError('MEAL_ENTRY_NOT_FOUND', 404, 'Meal entry not found')
  }
  try {
    const entry = await fastify.prisma.mealEntry.update({
      where: { id: entryId },
      data: {
        date: parseDateKey(body.date),
        mealType: body.mealType,
        food: body.food,
        calories: body.calories,
        protein: body.protein,
        carbs: body.carbs,
        fat: body.fat,
        quantity: body.quantity,
        unit: body.unit,
        ...(body.time !== undefined ? { time: body.time } : {}),
      },
    })
    return toApiMealEntry(entry)
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('MEAL_ENTRY_NOT_FOUND', 404, 'Meal entry not found')
    }
    throw err
  }
}

export async function deleteEntry(fastify: FastifyInstance, userId: string, entryId: string): Promise<void> {
  const entry = await fastify.prisma.mealEntry.findFirst({ where: { id: entryId, userId } })
  if (!entry) {
    throw new NexusError('MEAL_ENTRY_NOT_FOUND', 404, 'Meal entry not found')
  }
  try {
    await fastify.prisma.mealEntry.delete({ where: { id: entryId } })
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new NexusError('MEAL_ENTRY_NOT_FOUND', 404, 'Meal entry not found')
    }
    throw err
  }
}

export async function getLogs(fastify: FastifyInstance, userId: string, date: string): Promise<NutritionLogResponse> {
  const entries = await fastify.prisma.mealEntry.findMany({
    where: { userId, date: parseDateKey(date) },
    orderBy: { createdAt: 'asc' },
  })

  const totals = entries.reduce(
    (acc, e) => ({
      calories: acc.calories + e.calories,
      protein: acc.protein + e.protein,
      carbs: acc.carbs + e.carbs,
      fat: acc.fat + e.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )

  return { entries: entries.map(toApiMealEntry), totals }
}

// Mel, 2026-09-26 — every day of the range with its totals (0 when nothing
// was logged), for the MyFitnessPal-like week strip.
export async function getSummary(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
): Promise<NutritionDaySummary[]> {
  const rows = await fastify.prisma.mealEntry.groupBy({
    by: ['date'],
    where: { userId, date: { gte: parseDateKey(from), lte: parseDateKey(to) } },
    _sum: { calories: true, protein: true, carbs: true, fat: true },
  })
  const byDay = new Map(rows.map((row) => [row.date.toISOString().slice(0, 10), row._sum]))
  const days: NutritionDaySummary[] = []
  for (let date = from; date <= to; ) {
    const sum = byDay.get(date)
    days.push({
      date,
      calories: Math.round(sum?.calories ?? 0),
      protein: Math.round(sum?.protein ?? 0),
      carbs: Math.round(sum?.carbs ?? 0),
      fat: Math.round(sum?.fat ?? 0),
    })
    const next = new Date(`${date}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    date = next.toISOString().slice(0, 10)
  }
  return days
}
