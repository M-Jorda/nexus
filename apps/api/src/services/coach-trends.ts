// Story 27.3: the trend rules are shared with the phone — they live in
// @nexus/types (packages/types/src/coach-trends.ts); re-exported here so the
// API's imports and tests keep their path.
export { detectTrends, templateAlert, trendGuidance, WEIGHT_CONTEXT_DAYS } from '@nexus/types'
export type { Trend, TrendKind, WeightContext } from '@nexus/types'
