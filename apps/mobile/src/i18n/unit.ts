// Mel, 2026-11-04 — the weight unit in use, kept apart (no imports) so the
// dictionaries can write it without an import cycle. Set by the locale store
// through lib/units.ts.

export type WeightUnit = 'kg' | 'lb';

let current: WeightUnit = 'kg';

export const unit = (): WeightUnit => current;

export function setUnit(value: WeightUnit): void {
  current = value;
}
