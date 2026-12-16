import { describe, expect, it } from 'vitest'
import { defaultPortion, foodPortions, parseServing } from '@nexus/types'

// packages/types/src/food-portions.ts — Mel, 2026-11-12: « 1 barre, 2 barres »
// for a Kinder Bueno, « petit, moyen, gros » for an onion.
describe('parseServing', () => {
  it('reads one unit of a multi-unit serving', () => {
    expect(parseServing('2 barres (43 g)', 43)).toEqual({ label: 'barre', grams: 21.5 })
  })

  it('keeps a single unit as is', () => {
    expect(parseServing('1 barre (21,5 g)', null)).toEqual({ label: 'barre', grams: 21.5 })
    expect(parseServing('1 biscuit = 12,5g', undefined)).toEqual({ label: 'biscuit', grams: 12.5 })
  })

  it('gives no label when the serving names no unit', () => {
    expect(parseServing('30 g', 30)).toEqual({ grams: 30 })
    expect(parseServing('1 portion (30 g)', 30)).toEqual({ grams: 30 })
  })

  it('is undefined without a weight', () => {
    expect(parseServing('1 barre', undefined)).toBeUndefined()
    expect(parseServing(undefined, undefined)).toBeUndefined()
  })
})

describe('foodPortions', () => {
  it('puts a product’s serving first', () => {
    expect(foodPortions({ name: 'Kinder Bueno', servingGrams: 21.5, servingLabel: 'barre' })).toEqual([
      { kind: 'serving', grams: 21.5, label: 'barre' },
    ])
  })

  it('gives the sizes of a raw vegetable, by its CIQUAL name', () => {
    const portions = foodPortions({ name: 'Oignon, cru' })
    expect(portions.map((p) => [p.kind, p.grams])).toEqual([
      ['small', 70],
      ['medium', 110],
      ['large', 150],
    ])
    expect(defaultPortion(portions)?.grams).toBe(110)
  })

  it('takes the longest name (potato, not apple) and the gender', () => {
    expect(foodPortions({ name: 'Pomme de terre, sans peau, crue' })[1]).toEqual({
      kind: 'medium',
      grams: 170,
      feminine: true,
    })
    expect(foodPortions({ name: 'Pomme, pulpe et peau, crue' })[1]?.grams).toBe(180)
  })

  it('knows the English and Spanish names', () => {
    expect(foodPortions({ name: 'Onion, raw' }, 'en')[1]?.grams).toBe(110)
    expect(foodPortions({ name: 'Garlic, fresh' }, 'en')).toEqual([
      { kind: 'piece', grams: 5, label: 'clove', feminine: true },
    ])
  })

  it('leaves out what isn’t a whole fruit or vegetable', () => {
    expect(foodPortions({ name: 'Abricot, dénoyauté, sec' })).toEqual([])
    expect(foodPortions({ name: 'Tomate, concentré, appertisé' })).toEqual([])
    expect(foodPortions({ name: 'Oeuf, blanc (blanc d’oeuf), cru' })).toEqual([])
    expect(foodPortions({ name: 'Apple pie' }, 'en')).toEqual([])
    expect(foodPortions({ name: 'Pearl barley' }, 'en')).toEqual([])
  })

  it('keeps a date, always dried', () => {
    expect(foodPortions({ name: 'Datte, pulpe et peau, sèche' })[0]?.grams).toBe(8)
  })
})
