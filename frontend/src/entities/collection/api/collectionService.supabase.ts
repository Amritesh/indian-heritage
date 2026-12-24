import { normalizeArchiveCollection } from '@/backend-support/mappers/normalizeArchiveCollection';
import { type ArchiveCollectionRow } from '@/backend-support/schemas/archive';
import { CollectionRecord } from '@/entities/collection/model/types';
import { supabaseCount, supabaseMaybeSingle, supabaseSelect } from '@/shared/services/supabase';
import { gsUrlToHttps } from '@/shared/lib/formatters';

const COLLECTION_SELECT =
  'id,canonical_id,slug,title,subtitle,description,long_description,era_label,country_code,cover_image_path,status,sort_order,domain_id';

type ArchiveDomainRow = { id: string; slug: string; name: string };
type CollectionMediaRow = { storage_path: string; public_url: string | null; alt_text: string | null; caption: string | null };

async function hydrateCollectionDomains(collections: CollectionRecord[]) {
  const ids = [...new Set(collections.map(collection => collection.domainId).filter(Boolean))];
  if (!ids.length) return collections;
  const domains = await supabaseSelect<ArchiveDomainRow>('domains', { select: 'id,slug,name', id: `in.(${ids.join(',')})` });
  const domainMap = new Map(domains.map(domain => [domain.id, domain]));
  return collections.map(collection => ({ ...collection,
    domainSlug: domainMap.get(collection.domainId ?? '')?.slug ?? collection.domainSlug,
    domainName: domainMap.get(collection.domainId ?? '')?.name ?? collection.domainName,
  }));
}

export async function getCollectionsFromSupabase(): Promise<CollectionRecord[]> {
  const collectionRows = await supabaseSelect<ArchiveCollectionRow>('collections', {
    select: COLLECTION_SELECT,
    status: 'eq.published',
    order: 'sort_order.asc',
  });
  const normalizedCollections = collectionRows.map(normalizeArchiveCollection);
  // Cards need exact public counts, not every item and its valuation profile.
  // HEAD requests transfer no item rows; valuations stay on individual records.
  const [collections, counts] = await Promise.all([
    hydrateCollectionDomains(normalizedCollections),
    Promise.all(normalizedCollections.map(collection => supabaseCount('items', {
      collection_id: `eq.${collection.id}`,
      review_status: 'eq.published',
      visibility: 'eq.public',
    }))),
  ]);
  return collections.map((collection, index) => ({ ...collection, itemCount: counts[index] }));
}

export async function getCollectionBySlugFromSupabase(slug: string): Promise<CollectionRecord | null> {
  const row = await supabaseMaybeSingle<ArchiveCollectionRow>('collections', {
    select: COLLECTION_SELECT,
    slug: `eq.${slug}`,
    status: 'eq.published',
    limit: 1,
  });

  if (!row) return null;

  const [collections, itemCount, mediaRows] = await Promise.all([
    hydrateCollectionDomains([normalizeArchiveCollection(row)]),
    supabaseCount('items', {
      collection_id: `eq.${row.id}`, review_status: 'eq.published', visibility: 'eq.public',
    }),
    supabaseSelect<CollectionMediaRow>('media_assets', {
      select: 'storage_path,public_url,alt_text,caption', target_kind: 'eq.collection',
      target_id: `eq.${row.id}`, order: 'sort_order.asc',
    }),
  ]);
  const collection = collections[0];
  if (!collection) return null;
  return { ...collection, itemCount, sourceMedia: mediaRows.map(media => ({
    gsUrl: media.storage_path.startsWith('gs://') ? media.storage_path : '',
    storagePath: media.storage_path, downloadUrl: gsUrlToHttps(media.public_url || media.storage_path),
    alt: media.alt_text ?? '', caption: media.caption ?? undefined,
  })) };
}
