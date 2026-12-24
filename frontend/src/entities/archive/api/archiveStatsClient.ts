import { getArchivePublicStatsFromSupabase, type ArchivePublicStats } from '@/entities/archive/api/archiveStatsService';

export async function getArchivePublicStatsFromApi(): Promise<ArchivePublicStats> {
  let stats: ArchivePublicStats;
  try {
    const response = await fetch('/archive-stats-20261224-v1.json');
    if (!response.ok) {
      throw new Error(`Archive stats request failed (${response.status})`);
    }
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object'
      || !['items', 'collections', 'materials', 'totalWorth'].every((key) => {
        const value = (payload as Record<string, unknown>)[key];
        return typeof value === 'number' && Number.isFinite(value) && value >= 0;
      })) {
      throw new Error('Archive stats response is invalid');
    }
    stats = payload as ArchivePublicStats;
  } catch (error) {
    const fallback = await getArchivePublicStatsFromSupabase();
    if (fallback) return fallback;
    throw error;
  }

  // Immutable, freshly paginated publication snapshot; avoids the legacy API's
  // mixed valuation policies and repeated full-catalogue browser reads.
  return stats;
}
