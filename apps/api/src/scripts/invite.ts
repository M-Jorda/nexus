import { inviteSecret, makeInvite } from '../lib/invite-code.js'
import { addDays, parisDate } from '../lib/day-keys.js'

// Mel, 2026-11-04 (NEXUS Alpha) — an invitation code for a friend, to type in
// the app's « Créer un compte » (one account per code):
//   docker compose --env-file ../.env exec api \
//     node apps/api/dist/apps/api/src/scripts/invite.js <prénom> [jours, 30 par défaut]
// The code can create its account until that day (included), which is also
// written as the account's end of beta.

function main(): void {
  const [firstName, daysArg] = process.argv.slice(2)
  const days = daysArg === undefined ? 30 : Number(daysArg)
  if (!firstName || !Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('Usage : invite.js <prénom> [jours, de 1 à 365 ; 30 par défaut]')
  }
  const jwtSecret = process.env.NEXUS_JWT_SECRET
  if (!jwtSecret) throw new Error('NEXUS_JWT_SECRET manquant (lancer dans le conteneur de l’API).')
  const endsOn = addDays(parisDate(new Date()), days)
  const code = makeInvite(
    inviteSecret({
      NEXUS_INVITE_SECRET: process.env.NEXUS_INVITE_SECRET,
      NEXUS_JWT_SECRET: jwtSecret,
    }),
    firstName,
    endsOn,
  )
  console.log(`Code pour ${firstName}, valable jusqu’au ${endsOn} inclus :\n\n  ${code}\n`)
  // Mel, 2026-11-04: not to be forgotten at the NEXUS Alpha launch.
  console.warn(CLAUDE_WARNING)
}

const CLAUDE_WARNING = `⚠️  AVANT DE DONNER CE CODE : les relais d’IA du serveur (/ai/json, /ai/vision)
   essaient Claude (l’abonnement de Mel) pour TOUS les comptes. Les réserver au
   compte de Mel d’abord — voir _bmad-output/planning-artifacts/alpha-launch-checklist.md.`

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
