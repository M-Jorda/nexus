import { describe, expect, it } from 'vitest'
import { checkInvite, inviteName, inviteSecret, makeInvite } from './invite-code.js'

const SECRET = 'x'.repeat(40)

describe('invitation codes', () => {
  it('names the friend, keeps the end date, and checks back', () => {
    const code = makeInvite(SECRET, 'Élodie-Anne', '2026-12-05')
    expect(code).toMatch(/^ELODIEANNE-20261205-[2-9A-Z]{8}$/)
    expect(checkInvite(SECRET, code, '2026-11-04')).toEqual({
      ok: true,
      code,
      name: 'ELODIEANNE',
      endsOn: '2026-12-05',
    })
    // Typed by hand: case and spaces don't matter; the last day still counts.
    expect(checkInvite(SECRET, ` ${code.toLowerCase()} `, '2026-12-05').ok).toBe(true)
  })

  it('refuses a changed name, date or signature, another key, and an expired code', () => {
    const code = makeInvite(SECRET, 'Alex', '2026-12-05')
    expect(checkInvite(SECRET, code.replace('ALEX', 'ALEXA'), '2026-11-04')).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(checkInvite(SECRET, code.replace('20261205', '20271205'), '2026-11-04')).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(
      checkInvite(SECRET, `${code.slice(0, -1)}${code.endsWith('Z') ? 'Y' : 'Z'}`, '2026-11-04').ok,
    ).toBe(false)
    expect(checkInvite('y'.repeat(40), code, '2026-11-04').ok).toBe(false)
    expect(checkInvite(SECRET, code, '2026-12-06')).toEqual({ ok: false, reason: 'expired' })
    expect(checkInvite(SECRET, 'n’importe quoi', '2026-11-04')).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('derives its key from the JWT secret when none is set', () => {
    expect(inviteSecret({ NEXUS_JWT_SECRET: SECRET })).toHaveLength(64)
    expect(inviteSecret({ NEXUS_INVITE_SECRET: 'z'.repeat(32), NEXUS_JWT_SECRET: SECRET })).toBe(
      'z'.repeat(32),
    )
    expect(inviteName("O'Neil Jr")).toBe('ONEILJR')
  })
})
