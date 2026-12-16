// Integration tests run against a real Postgres. A cleanup like
// `deleteMany({ where: { userId } })` whose userId is still undefined (its
// beforeAll failed before creating the user) is an *unfiltered* delete —
// Prisma drops undefined filters — and wiped real user data once
// (2026-09-23 incident: notes/habits/events of every account deleted).
// Every per-user cleanup must go through this: it refuses instead.
export function scopedTo(userId: string | undefined): { userId: string } {
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new Error('Refusing an unscoped cleanup: test userId is undefined (beforeAll failed?)')
  }
  return { userId }
}
