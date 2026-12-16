import { describe, expect, it, vi } from 'vitest'

vi.mock('./ai/llm-chat-service.js', () => ({ generateJson: vi.fn() }))

const { inferEventKind } = await import('./revision-service.js')

describe('inferEventKind', () => {
  it.each([
    ['Entretien Acme', null, 'interview'],
    ['Interview Globex', null, 'interview'],
    ['RDV', 'Entrevue avec la RH de Initech', 'interview'],
    ['Entretien de la voiture', null, null],
    ['entretien chaudière', null, null],
    ['Correction piscine', null, 'correction'],
    ['Soutenance projet', null, 'correction'],
    ['Peer review', null, 'correction'],
    ['Dîner chez Julie', null, null],
  ])('%s / %s → %s', (title, description, kind) => {
    expect(inferEventKind(title, description)).toBe(kind)
  })
})
