// Mirrors apps/api/src/services/exercise-service.ts::toNameKey — the
// server's case/Unicode-insensitive uniqueness key for exercise names, so
// the phone can spot a duplicate before it becomes a sync failure.
export function toNameKey(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('fr');
}
