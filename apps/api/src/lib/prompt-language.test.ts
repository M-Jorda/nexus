import { describe, expect, it } from 'vitest'
import { inAppLocale, SORT_INSTRUCTION } from '@nexus/types'

// Mel, 2026-11-25 — what the PC writes reads in the app's language.
describe('inAppLocale', () => {
  it('leaves an instruction as it is in French, or with no language known', () => {
    expect(inAppLocale('Écris en français.', 'fr')).toBe('Écris en français.')
    expect(inAppLocale('Écris en français.', null)).toBe('Écris en français.')
  })

  it('names the app language wherever French was named', () => {
    expect(inAppLocale('Écris en français. En français, court.', 'en')).toBe('Écris en anglais. En anglais, court.')
    expect(inAppLocale('Names in French.', 'es')).toBe('Names in Spanish.')
  })

  it('says the language when the instruction names none', () => {
    expect(inAppLocale('Tu es le coach.', 'es')).toBe('Tu es le coach.\nÉcris tout ce que la personne lira en espagnol.')
  })
})

describe('the sort of a note', () => {
  it('writes in the language the note is written in', () => {
    expect(SORT_INSTRUCTION).toContain('dans la langue dans laquelle la note est écrite')
    expect(SORT_INSTRUCTION).not.toContain('Écris tout en français')
  })
})
