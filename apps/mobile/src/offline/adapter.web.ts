import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
// @ts-expect-error lokijs ships no types
import { LokiMemoryAdapter } from 'lokijs';
import { schema } from './schema';
import { migrations } from './migrations';

// Mel, 2026-11-07 — the web demo: « rien n'est gardé en mémoire, tout
// s'efface si on quitte » — the database lives in memory only (never the
// browser's IndexedDB), filled with the demo's sample data at start.
export function makeAdapter() {
  return new LokiJSAdapter({
    schema,
    migrations,
    useWebWorker: false,
    useIncrementalIndexedDB: false,
    _testLokiAdapter: new LokiMemoryAdapter(),
  });
}
