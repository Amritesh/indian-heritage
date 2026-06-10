import fs from 'node:fs';
import path from 'node:path';
import { 
  readSnapshotFile, 
  buildMigrationPayload, 
  MigrationPayloadBundle, 
  FirebaseArchiveSnapshot 
} from '../import-supabase-archive';
import { 
  materializeCanonicalArchiveSnapshots, 
  resolveArchiveSnapshotPaths 
} from '../lib/archiveSnapshotSources';
import { runArchiveVerification } from '../verify-supabase-migration';

export interface IngestContext {
  projectRoot: string;
  target?: string;
  collectionSlug?: string;
  replace?: boolean;
  deploy?: boolean;
}

/**
 * Collection Discovery Agent
 * Responsible for finding and validating source manifests/snapshots.
 *
 * Behaviour:
 * - When an explicit `--target` file/dir is provided, it is honoured as-is and
 *   `--collection` (if also provided) is treated as a slug override applied to
 *   that one input.
 * - When `--collection <slug>` is provided WITHOUT a target, ONLY the snapshot
 *   for that slug is resolved. (Previously this code resolved every enabled
 *   collection's snapshot and then forced their slug to the requested one,
 *   which caused N collections to be processed N times under the same slug —
 *   the "Processing Collection: regular" loop bug.)
 * - When neither is provided, every enabled collection is resolved.
 */
export class CollectionDiscoveryAgent {
  async discover(ctx: IngestContext) {
    console.log('[DiscoveryAgent] Looking for snapshots...');

    if (ctx.collectionSlug && !ctx.target) {
      const snapshotPaths = resolveArchiveSnapshotPaths({
        projectRoot: ctx.projectRoot,
        collectionSlugs: [ctx.collectionSlug],
      });
      // No slug override needed — the slug is exactly what we asked for.
      return materializeCanonicalArchiveSnapshots(snapshotPaths, {
        projectRoot: ctx.projectRoot,
      });
    }

    const snapshotPaths = resolveArchiveSnapshotPaths({
      target: ctx.target,
      projectRoot: ctx.projectRoot,
    });
    return materializeCanonicalArchiveSnapshots(snapshotPaths, {
      projectRoot: ctx.projectRoot,
      // Only override when the user pointed at a specific target and also
      // specified the slug (e.g. "ingest this paired-output dir as 'regular'").
      collectionSlugOverride: ctx.target ? ctx.collectionSlug : undefined,
    });
  }
}

/**
 * Metadata Normalization Agent
 * Responsible for normalizing title, ruler, chronology, etc.
 */
export class MetadataNormalizationAgent {
  async normalize(filePath: string, collectionSlug?: string): Promise<MigrationPayloadBundle> {
    console.log(`[NormalizationAgent] Normalizing ${path.basename(filePath)}...`);
    const snapshot = readSnapshotFile(filePath, collectionSlug);
    return buildMigrationPayload(snapshot);
  }
}

/**
 * Supabase Sync Agent
 * Responsible for idempotent upserts to Supabase.
 */
export class SupabaseSyncAgent {
  // This will use the logic from import-supabase-archive.ts
  // but I'll refactor it to be cleaner if needed.
  // For now, I'll export a method that takes the payload and syncs it.
}

/**
 * Verification Agent
 * Runs sanity checks on the ingested data.
 */
export class VerificationAgent {
  async verify(snapshotFiles: string[]) {
    console.log('[VerificationAgent] Running sanity checks...');
    return runArchiveVerification({ snapshotFiles });
  }
}
