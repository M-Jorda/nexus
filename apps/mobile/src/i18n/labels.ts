// A table of names read when shown, in the language in use: keeps the
// `TABLE[key]` form of the tables that were French constants (muscles,
// outings…), so their callers don't change.
export function liveLabels<K extends string>(
  keys: readonly K[],
  read: (key: K) => string,
): Readonly<Record<K, string>> {
  const table = {} as Record<K, string>;
  for (const key of keys) Object.defineProperty(table, key, { get: () => read(key), enumerable: true });
  return table;
}
