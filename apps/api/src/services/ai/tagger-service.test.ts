import { describe, expect, it } from 'vitest'
import { tagNote } from './tagger-service.js'

describe('tagNote', () => {
  it('AC1: French task content is tagged and detected as fr', () => {
    const result = tagNote('Acheter du pain demain')
    expect(result.tags).toEqual(['task'])
    expect(result.language).toBe('fr')
  })

  it('AC2/AC6: English task content is tagged and detected as en', () => {
    const result = tagNote('Buy groceries tomorrow')
    expect(result.language).toBe('en')
    expect(result.tags).toContain('task')
  })

  it('falls back to reflection when no keyword matches', () => {
    const result = tagNote('The sky was a strange shade of orange tonight')
    expect(result.tags).toEqual(['reflection'])
  })

  it('assigns multiple tags when content matches multiple categories', () => {
    const result = tagNote('Why should I buy milk tomorrow?')
    expect(result.tags).toContain('task')
    expect(result.tags).toContain('question')
  })

  it('returns a null language for content too short/ambiguous to detect', () => {
    const result = tagNote('ok')
    expect(result.language).toBeNull()
  })
})
