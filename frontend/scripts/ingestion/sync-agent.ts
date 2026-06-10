import {
  MigrationPayloadBundle,
  runArchiveImport
} from '../import-supabase-archive';

/**
 * Supabase Sync Agent
 * Performs ordered idempotent upserts to Supabase.
 */
export class SupabaseSyncAgent {
  async sync(
    collectionSlug?: string,
    target?: string,
    options: { replace?: boolean; snapshotFile?: string } = {},
  ) {
    console.log(`[SyncAgent] Syncing collection: ${collectionSlug || 'all'}...`);
    return runArchiveImport({
      collectionSlug,
      target,
      replace: options.replace ?? false,
      // Pin to the already-discovered snapshot so runArchiveImport does not
      // re-resolve every enabled collection and stamp them all with the
      // current iteration's slug.
      snapshotFiles: options.snapshotFile ? [options.snapshotFile] : undefined,
    });
  }
}
