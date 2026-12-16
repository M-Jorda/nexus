import { createHmac, timingSafeEqual } from 'node:crypto'

// Mel, 2026-11-04 (NEXUS Alpha) — « les users peuvent créer un compte lors de
// la première connexion ? »: with an invitation code Mel gives, signed with
// the server's secret (as decided for the beta on 2026-10-08: a first name
// and an end date), e.g. ALEX-20261205-7F3K9QWM. Checked without the
// database; one account per code (auth-service.ts::register).

// No 0/O, 1/I/L: a code is read aloud and typed by hand.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const SIG_LENGTH = 8

// « Élodie-Anne » → « ELODIEANNE »: what the code shows of the first name.
export function inviteName(firstName: string): string {
  return firstName
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 16)
}

function signature(secret: string, name: string, endsOn: string): string {
  const digest = createHmac('sha256', secret).update(`nexus-invite|${name}|${endsOn}`).digest()
  let out = ''
  for (let i = 0; i < SIG_LENGTH; i += 1) out += ALPHABET[digest[i]! % ALPHABET.length]
  return out
}

// `endsOn`: YYYY-MM-DD, the last day the code can create an account (and the
// end of that account's beta).
export function makeInvite(secret: string, firstName: string, endsOn: string): string {
  const name = inviteName(firstName)
  if (!name) throw new Error('first name without letters')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) throw new Error('endsOn: YYYY-MM-DD')
  return `${name}-${endsOn.replaceAll('-', '')}-${signature(secret, name, endsOn)}`
}

export type InviteCheck =
  | { ok: true; code: string; name: string; endsOn: string }
  | { ok: false; reason: 'invalid' | 'expired' }

// `today`: YYYY-MM-DD. Spaces and case don't matter.
export function checkInvite(secret: string, raw: string, today: string): InviteCheck {
  const code = raw.trim().toUpperCase().replace(/\s+/g, '')
  const match = /^([A-Z]{1,16})-(\d{4})(\d{2})(\d{2})-([2-9A-Z]{8})$/.exec(code)
  if (!match) return { ok: false, reason: 'invalid' }
  const [, name, year, month, day, given] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  const endsOn = `${year}-${month}-${day}`
  const expected = Buffer.from(signature(secret, name, endsOn))
  if (!timingSafeEqual(expected, Buffer.from(given))) return { ok: false, reason: 'invalid' }
  if (endsOn < today) return { ok: false, reason: 'expired' }
  return { ok: true, code, name, endsOn }
}

// The key the codes are signed with: NEXUS_INVITE_SECRET, else one derived from
// the JWT secret (so a server works without a new setting).
export function inviteSecret(config: {
  NEXUS_INVITE_SECRET?: string | undefined
  NEXUS_JWT_SECRET: string
}): string {
  return (
    config.NEXUS_INVITE_SECRET ||
    createHmac('sha256', config.NEXUS_JWT_SECRET).update('nexus-invite-secret').digest('hex')
  )
}
