import { z } from 'zod'
import { calendarDateSchema } from '../lib/date-schema.js'

// Optional: the server has no reliable way to know the caller's local
// calendar day (it only sees its own clock, typically UTC in the Docker
// container) — a client near local midnight would otherwise get "today"
// bucketed to the wrong day. Clients pass their own locally-computed
// todayDateKey(); omitting it falls back to the server's UTC day.
export const dashboardSummaryQuerySchema = z.object({
  date: calendarDateSchema.optional(),
})
