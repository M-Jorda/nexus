import { PrismaClient } from '../../apps/api/src/lib/prisma-client.js'
import { hashPassword } from '../../apps/api/src/lib/password.js'

async function main(): Promise<void> {
  const email = process.env.NEXUS_SEED_EMAIL
  const password = process.env.NEXUS_SEED_PASSWORD

  if (!email || !password) {
    throw new Error('NEXUS_SEED_EMAIL and NEXUS_SEED_PASSWORD must be set to seed the initial user')
  }

  const passwordHash = await hashPassword(password)
  const prisma = new PrismaClient()

  try {
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash },
      create: { email, passwordHash },
    })
    console.log(`Seeded user ${user.email} (${user.id})`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
