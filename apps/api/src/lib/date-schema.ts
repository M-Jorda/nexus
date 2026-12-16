import { z } from 'zod'

// A regex-only check accepts shape-valid but calendar-invalid strings like
// "2026-02-30" — `new Date(...)` doesn't reject these either, it silently
// rolls them over to a different date (2026-02-30 -> 2026-03-02) instead of
// throwing. The only reliable check is a round-trip: construct the date from
// its parts and verify the parts survive unchanged.
function isValidCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) {
    return false
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine(isValidCalendarDate, 'Date must be a valid calendar date')

// Optimistic-concurrency token for PUT routes (deferred-work.md: "no
// optimistic concurrency control" was flagged since Story 2.1's review). The
// client echoes back the `updatedAt` it last read; the service turns the
// write into a compare-and-swap against it instead of blindly overwriting
// whatever is currently stored — see e.g. workout-service.ts::update.
// Optional so a caller not yet passing it keeps today's unconditional-update
// behavior unchanged.
export const expectedUpdatedAtSchema = z.string().datetime().optional()
