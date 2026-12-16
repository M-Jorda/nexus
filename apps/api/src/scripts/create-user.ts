import { createInterface } from 'node:readline'
import type { Prisma } from '@prisma/client'
import { isValidFirstName, type PersonalInfo } from '@nexus/types'
import { PrismaClient } from '../lib/prisma-client.js'
import { hashPassword } from '../lib/password.js'

// Mel, 2026-10-08 — the beta: an account on a fresh server, without Node on
// the host (the API image has everything):
//   docker compose --env-file ../.env exec api \
//     node apps/api/dist/apps/api/src/scripts/create-user.js <email> [prénom]
// The password is asked for (never on the command line: it would stay in the
// shell's history). An existing account gets the new password (and the first
// name, when given) — its data is untouched.
const MIN_PASSWORD = 12

async function main(): Promise<void> {
  const [email, ...names] = process.argv.slice(2)
  const firstName = names.join(' ').trim() || null
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: create-user.js <email> [prénom]')
  }
  if (firstName && !isValidFirstName(firstName)) {
    throw new Error('Prénom : des lettres, tirets et apostrophes, 3 mots et 40 caractères au plus.')
  }

  // Lines read through the iterator are buffered: two pasted at once both count.
  const input = createInterface({ input: process.stdin })
  const lines = input[Symbol.asyncIterator]()
  const ask = async (question: string): Promise<string> => {
    process.stdout.write(question)
    const line = await lines.next()
    return line.done ? '' : String(line.value)
  }
  const password = await ask(`Mot de passe pour ${email} (${MIN_PASSWORD} caractères au moins) : `)
  const again = await ask('Le même, encore une fois : ')
  input.close()
  process.stdout.write('\n')
  if (password.length < MIN_PASSWORD)
    throw new Error(`Mot de passe trop court (${MIN_PASSWORD} caractères au moins).`)
  if (password !== again) throw new Error('Les deux mots de passe ne correspondent pas.')

  const prisma = new PrismaClient()
  try {
    const passwordHash = await hashPassword(password)
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { personalInfo: true },
    })
    const info = {
      ...((existing?.personalInfo as Partial<PersonalInfo> | null) ?? {}),
      ...(firstName ? { firstName } : {}),
    } as Prisma.InputJsonObject
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, personalInfo: info },
      create: { email, passwordHash, personalInfo: info },
    })
    console.log(
      `${existing ? 'Compte mis à jour' : 'Compte créé'} : ${user.email}${firstName ? ` (${firstName})` : ''}`,
    )
  } finally {
    await prisma.$disconnect()
  }
}

await main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
