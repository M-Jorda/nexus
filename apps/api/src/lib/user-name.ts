import type { PrismaClient } from '@prisma/client'
import { isAppLocale, type AppLocale, type PersonalInfo } from '@nexus/types'

// Mel, 2026-10-08 — the first name the AI's prompts use for this user
// (@nexus/types prompt-name.ts); null when the profile has none or can't be
// read (a client without `user`, as some services' narrowed ones) — the
// prompts then say "l'utilisateur", never fail.
export async function userFirstName(prisma: object, userId: string): Promise<string | null> {
  try {
    const users = (prisma as Partial<Pick<PrismaClient, 'user'>>).user
    const user = await users?.findUnique({ where: { id: userId }, select: { personalInfo: true } })
    const info = user?.personalInfo as Partial<PersonalInfo> | null | undefined
    return typeof info?.firstName === 'string' && info.firstName.trim()
      ? info.firstName.trim()
      : null
  } catch {
    return null
  }
}

// Mel, 2026-11-25 — the app's language (sent by the phone), for what the PC
// writes for the user; null (French) when unknown or unreadable.
export async function userAppLocale(prisma: object, userId: string): Promise<AppLocale | null> {
  try {
    const users = (prisma as Partial<Pick<PrismaClient, 'user'>>).user
    const user = await users?.findUnique({ where: { id: userId }, select: { personalInfo: true } })
    const value = (user?.personalInfo as Partial<PersonalInfo> | null | undefined)?.appLocale
    return isAppLocale(value) ? value : null
  } catch {
    return null
  }
}
