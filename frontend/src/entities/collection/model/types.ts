import type { MediaRecord } from '@/entities/media/model/types';

export type CollectionRecord = {
  sourceMedia?: MediaRecord[];
  id: string;
  canonicalId?: string;
  slug: string;
  name: string;
  displayName: string;
  description: string;
  longDescription: string;
  heroEyebrow: string;
  culture: string;
  periodLabel: string;
  sourceUrl: string;
  heroImage: string;
  thumbnailImage: string;
  itemCount: number;
  filterableMaterials: string[];
  estimatedWorth: number;
  sortOrder: number;
  status: string;
  enabled: boolean;
  lastSyncedAt?: string | null;
  domainId?: string;
  domainSlug?: string;
  domainName?: string;
};
