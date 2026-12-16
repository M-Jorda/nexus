import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { MealType } from '@nexus/types'
import { NexusError } from '../lib/nexus-error.js'
import * as nutritionService from './nutrition-service.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'

interface FakeMealEntry {
  id: string
  userId: string
  date: Date
  mealType: string
  food: string
  calories: number
  protein: number
  carbs: number
  fat: number
  quantity: number
  unit: string
  createdAt: Date
}

function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`)
}

function makeFakeFastify(initialEntries: FakeMealEntry[] = []): FastifyInstance {
  const entries = [...initialEntries]
  let counter = 0

  return {
    prisma: {
      mealEntry: {
        create: vi.fn(async ({ data }: { data: Omit<FakeMealEntry, 'id' | 'createdAt'> }) => {
          counter += 1
          const entry: FakeMealEntry = { id: `entry-${counter}`, createdAt: new Date(), ...data }
          entries.push(entry)
          return { ...entry }
        }),
        findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) => {
          const entry = entries.find((e) => e.id === where.id && e.userId === where.userId)
          return entry ? { ...entry } : null
        }),
        findMany: vi.fn(async ({ where }: { where: { userId: string; date: Date } }) => {
          return entries
            .filter((e) => e.userId === where.userId && e.date.getTime() === where.date.getTime())
            .map((e) => ({ ...e }))
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const index = entries.findIndex((e) => e.id === where.id)
          if (index === -1) throw new Error('not found')
          const [removed] = entries.splice(index, 1)
          return removed
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('nutrition-service — meal entries', () => {
  it('AC3: creates a meal entry and returns it', async () => {
    const fastify = makeFakeFastify()
    const entry = await nutritionService.createEntry(fastify, USER_ID, {
      date: '2026-06-18',
      mealType: MealType.LUNCH,
      food: 'Chicken breast',
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      quantity: 150,
      unit: 'g',
    })

    expect(entry.food).toBe('Chicken breast')
    expect(entry.mealType).toBe('lunch')
  })

  it('AC4: aggregates daily totals across meal types for a given date', async () => {
    const fastify = makeFakeFastify()
    await nutritionService.createEntry(fastify, USER_ID, {
      date: '2026-06-18',
      mealType: MealType.BREAKFAST,
      food: 'Oats',
      calories: 300,
      protein: 10,
      carbs: 50,
      fat: 5,
      quantity: 100,
      unit: 'g',
    })
    await nutritionService.createEntry(fastify, USER_ID, {
      date: '2026-06-18',
      mealType: MealType.LUNCH,
      food: 'Chicken breast',
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      quantity: 150,
      unit: 'g',
    })
    // A different day must not pollute the requested date's totals.
    await nutritionService.createEntry(fastify, USER_ID, {
      date: '2026-06-19',
      mealType: MealType.DINNER,
      food: 'Rice',
      calories: 500,
      protein: 5,
      carbs: 100,
      fat: 1,
      quantity: 200,
      unit: 'g',
    })

    const logs = await nutritionService.getLogs(fastify, USER_ID, '2026-06-18')

    expect(logs.entries).toHaveLength(2)
    expect(logs.totals.calories).toBe(465)
    expect(logs.totals.protein).toBe(41)
  })

  it('AC5: deleting an entry removes it and totals recompute', async () => {
    const fastify = makeFakeFastify()
    const entry = await nutritionService.createEntry(fastify, USER_ID, {
      date: '2026-06-18',
      mealType: MealType.SNACK,
      food: 'Apple',
      calories: 95,
      protein: 0.5,
      carbs: 25,
      fat: 0.3,
      quantity: 1,
      unit: 'serving',
    })

    await nutritionService.deleteEntry(fastify, USER_ID, entry.id)
    const logs = await nutritionService.getLogs(fastify, USER_ID, '2026-06-18')

    expect(logs.entries).toHaveLength(0)
    expect(logs.totals.calories).toBe(0)
  })

  it('deleting an entry owned by another user throws MEAL_ENTRY_NOT_FOUND', async () => {
    const fastify = makeFakeFastify([
      {
        id: 'entry-other',
        userId: 'other-user',
        date: day('2026-06-18'),
        mealType: 'lunch',
        food: 'Salad',
        calories: 100,
        protein: 2,
        carbs: 10,
        fat: 1,
        quantity: 1,
        unit: 'serving',
        createdAt: new Date(),
      },
    ])

    await expect(nutritionService.deleteEntry(fastify, USER_ID, 'entry-other')).rejects.toThrow(NexusError)
  })
})

// Only prisma.ciqualFood.findMany is used by the search.
function fakeFastify(foods: Array<{ code: number; name: string; nameKey: string }>) {
  return {
    prisma: {
      ciqualFood: {
        findMany: vi.fn().mockResolvedValue(
          foods.map((food) => ({ ...food, calories: 90, protein: 1, carbs: 20, fat: 0.3 })),
        ),
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

describe('nutrition-service — Open Food Facts proxy', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = vi.fn()
    nutritionService.forgetKeptProducts()
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('AC1: search maps Open Food Facts products to IngredientResult', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        hits: [
          { product_name: 'Chicken (no data)' },
          {
            product_name: 'Chicken breast',
            nutriments: { 'energy-kcal_100g': 165, proteins_100g: 31, carbohydrates_100g: 0, fat_100g: 3.6 },
          },
          { product_name: undefined },
        ],
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)

    const results = await nutritionService.searchIngredients(fakeFastify([]), 'chicken breast')

    // Products without an energy value or a name aren't listed.
    expect(results).toHaveLength(1)
    expect(results[0]).toEqual({
      name: 'Chicken breast',
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      source: 'openfoodfacts',
    })
    expect(String(vi.mocked(global.fetch).mock.calls[0]?.[0])).toContain('/search?q=chicken%20breast')
  })

  it('reads what the search index lacks on each product page when the batch call fails — nutrients, a name in another language', async () => {
    const page = (product: object) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ({ ok: true, json: async () => ({ product }) }) as any
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/search?q=')) {
        return {
          ok: true,
          json: async () => ({
            hits: [
              { code: '111', product_name: 'Yaourt nature' },
              { code: '222', product_name: 'Skyr' },
              { code: '333', product_name: '' },
              { code: '444', product_name: 'Fromage blanc', nutriments: { 'energy-kcal_100g': 75, proteins_100g: 7 } },
            ],
          }),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any
      }
      if (url.includes('/product/222.json')) {
        return page({ nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 } })
      }
      if (url.includes('/product/333.json')) {
        return page({ product_name: '', product_name_es: 'Soja texturizada', nutriments: { 'energy-kcal_100g': 352, proteins_100g: 50 } })
      }
      return { ok: false, status: 503 } as Response
    })

    const results = await nutritionService.searchIngredients(fakeFastify([]), 'yaourt')

    // The one still without data (its page down) isn't listed.
    expect(results.map((r) => [r.name, r.calories, r.protein])).toEqual([
      ['Skyr', 63, 11],
      ['Soja texturizada', 352, 50],
      ['Fromage blanc', 75, 7],
    ])
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]))
    expect(urls[0]).toContain('langs=fr,es,en')
    // Only the products lacking something are read again.
    expect(urls.filter((url) => url.includes('/api/v2/product/')).sort()).toEqual([
      expect.stringContaining('/product/111.json'),
      expect.stringContaining('/product/222.json'),
      expect.stringContaining('/product/333.json'),
    ])
  })

  it('reads what the search index lacks in one batch call, once for the searches that follow', async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input)
      const body = url.includes('/search?q=')
        ? { hits: [{ code: '111', product_name: 'Yaourt nature' }, { code: '222', product_name: '' }] }
        : {
            products: [
              { code: '111', nutriments: { 'energy-kcal_100g': 52, proteins_100g: 3.2 } },
              { code: '222', product_name: '', product_name_es: 'Skyr', nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11 } },
            ],
          }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { ok: true, json: async () => body } as any
    })

    const first = await nutritionService.searchIngredients(fakeFastify([]), 'yaourt')
    const again = await nutritionService.searchIngredients(fakeFastify([]), 'yaourt n')

    expect(first.map((r) => [r.name, r.calories, r.protein])).toEqual([
      ['Yaourt nature', 52, 3.2],
      ['Skyr', 63, 11],
    ])
    expect(again).toEqual(first)
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]))
    // Two searches, one batch call, no product page.
    expect(urls).toHaveLength(3)
    expect(urls[1]).toContain('/api/v2/search?code=111,222&page_size=2')
  })

  it('keeps the hits that had data when the product pages are down', async () => {
    vi.mocked(global.fetch)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          hits: [
            { code: '111', product_name: 'Yaourt nature' },
            { code: '222', product_name: 'Skyr', nutriments: { 'energy-kcal_100g': 63 } },
          ],
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)
      .mockRejectedValueOnce(new Error('timeout'))

    const results = await nutritionService.searchIngredients(fakeFastify([]), 'yaourt')
    expect(results.map((r) => r.name)).toEqual(['Skyr'])
  })

  it('AC2: barcode lookup returns the ingredient when found', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name: 'Nutella',
          nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 },
        },
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)

    const ingredient = await nutritionService.getBarcode('3017620425035')
    expect(ingredient.name).toBe('Nutella')
  })

  it('AC2: barcode lookup throws BARCODE_NOT_FOUND when Open Food Facts has no match', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0 }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)

    await expect(nutritionService.getBarcode('0000000000000')).rejects.toMatchObject({
      code: 'BARCODE_NOT_FOUND',
      statusCode: 404,
    })
  })

  it('lists CIQUAL raw foods first — starting with the word, raw before cooked, shortest — then Open Food Facts', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ hits: [{ product_name: 'Nectar de banane', nutriments: { 'energy-kcal_100g': 47 } }] }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any)
    const fastify = fakeFastify([
      { code: 3, name: 'Gâteau à la banane', nameKey: 'gateau a la banane' },
      { code: 2, name: 'Banane plantain, cuite', nameKey: 'banane plantain, cuite' },
      { code: 1, name: 'Banane, pulpe, crue', nameKey: 'banane, pulpe, crue' },
    ])

    const results = await nutritionService.searchIngredients(fastify, 'Banane')

    expect(results.map((r) => [r.name, r.source])).toEqual([
      ['Banane, pulpe, crue', 'ciqual'],
      ['Banane plantain, cuite', 'ciqual'],
      ['Gâteau à la banane', 'ciqual'],
      ['Nectar de banane', 'openfoodfacts'],
    ])
    // Accent-free, lower-case matching on nameKey.
    expect(fastify.prisma.ciqualFood.findMany.mock.calls[0][0].where).toEqual({
      AND: [{ nameKey: { contains: 'banane' } }],
    })
  })

  it('keeps the CIQUAL results when Open Food Facts is down, and fails only with nothing at all', async () => {
    vi.mocked(global.fetch).mockResolvedValue({ ok: false, status: 503 } as Response)

    const generic = await nutritionService.searchIngredients(
      fakeFastify([{ code: 1, name: 'Banane, pulpe, crue', nameKey: 'banane, pulpe, crue' }]),
      'banane',
    )
    expect(generic.map((r) => r.name)).toEqual(['Banane, pulpe, crue'])

    await expect(nutritionService.searchIngredients(fakeFastify([]), 'banane')).rejects.toMatchObject({
      code: 'INGREDIENT_SEARCH_FAILED',
    })
  })
})
