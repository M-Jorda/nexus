import type { Prisma } from '@prisma/client'
import { PrismaClient } from '../lib/prisma-client.js'
import { addDays, parisDate } from '../lib/day-keys.js'

// Mel, 2026-11-04 (NEXUS Alpha) — a friend's beta is over: the app keeps
// working, without new builds (routes/app). This gives them more days, from
// today, or none for « no end »:
//   docker compose --env-file ../.env exec api \
//     node apps/api/dist/apps/api/src/scripts/extend-beta.js <email> [jours, 30 par défaut | sans-fin]

async function main(): Promise<void> {
  const [email, daysArg] = process.argv.slice(2)
  const endless = daysArg === 'sans-fin'
  const days = daysArg === undefined || endless ? 30 : Number(daysArg)
  if (!email || !Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('Usage : extend-beta.js <email> [jours, de 1 à 365 ; 30 par défaut | sans-fin]')
  }
  const prisma = new PrismaClient()
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { personalInfo: true } })
    if (!user) throw new Error(`Aucun compte pour ${email}.`)
    const betaEndsOn = endless ? null : addDays(parisDate(new Date()), days)
    const info = { ...((user.personalInfo as Record<string, unknown> | null) ?? {}), betaEndsOn }
    await prisma.user.update({
      where: { email },
      data: { personalInfo: info as Prisma.InputJsonObject },
    })
    console.log(
      betaEndsOn
        ? `${email} : mises à jour jusqu’au ${betaEndsOn} inclus.`
        : `${email} : sans fin.`,
    )
  } finally {
    await prisma.$disconnect()
  }
}

await main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
