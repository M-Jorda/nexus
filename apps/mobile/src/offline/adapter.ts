import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { schema } from './schema';
import { migrations } from './migrations';

export function makeAdapter() {
  return new SQLiteAdapter({
    schema,
    migrations,
    dbName: 'nexus',
    onSetUpError: (error) => {
      // No transient-retry story exists yet for a corrupted local DB — logging
      // is the honest floor; a reload/reset flow is future work (deferred-work.md).
      console.error('WatermelonDB failed to set up:', error);
    },
  });
}
