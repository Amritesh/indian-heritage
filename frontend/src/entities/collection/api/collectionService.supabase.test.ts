import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCollectionBySlugFromSupabase, getCollectionsFromSupabase } from '@/entities/collection/api/collectionService.supabase';

const supabaseMaybeSingleMock = vi.fn();
const supabaseSelectMock = vi.fn();
const supabaseCountMock = vi.fn();

vi.mock('@/shared/services/supabase', () => ({
  supabaseMaybeSingle: (...args: unknown[]) => supabaseMaybeSingleMock(...args),
  supabaseSelect: (...args: unknown[]) => supabaseSelectMock(...args),
  supabaseCount: (...args: unknown[]) => supabaseCountMock(...args),
}));

describe('collectionService.supabase', () => {
  it('uses existing storage media when a source page has no public URL', async () => {
    supabaseMaybeSingleMock.mockResolvedValue({ id: 'album', canonical_id: 'ahg:collection:album', slug: 'album', title: 'Album', description: '', status: 'published', sort_order: 1 });
    supabaseSelectMock.mockResolvedValue([{ storage_path: 'gs://archive-bucket/pages/front image.png', public_url: '', alt_text: 'Source page', caption: 'Identity unverified' }]);
    const collection = await getCollectionBySlugFromSupabase('album');
    expect(collection?.sourceMedia?.[0]).toMatchObject({
      gsUrl: 'gs://archive-bucket/pages/front image.png', storagePath: 'gs://archive-bucket/pages/front image.png',
      downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/archive-bucket/o/pages%2Ffront%20image.png?alt=media', caption: 'Identity unverified',
    });
  });
  beforeEach(() => {
    supabaseMaybeSingleMock.mockReset();
    supabaseSelectMock.mockReset();
    supabaseSelectMock.mockResolvedValue([]);
    supabaseCountMock.mockReset();
    supabaseCountMock.mockResolvedValue(2);
  });

  it('counts visible published items without downloading item pages or valuation profiles', async () => {
    supabaseSelectMock.mockImplementation(async (table: string) => {
      if (table === 'collections') return [{ id: 'collection-1', canonical_id: 'ahg:collection:coins:british', slug: 'british', title: 'British India', description: 'desc', status: 'published', sort_order: 1, domain_id: 'domain-1' }];
      if (table === 'domains') return [{ id: 'domain-1', slug: 'coins', name: 'Coins' }];
      return [];
    });
    const collections = await getCollectionsFromSupabase();
    expect(collections[0]).toMatchObject({ itemCount: 2, domainSlug: 'coins' });
    expect(supabaseCountMock).toHaveBeenCalledWith('items', { collection_id: 'eq.collection-1', review_status: 'eq.published', visibility: 'eq.public' });
    expect(supabaseSelectMock.mock.calls.map(call => call[0])).not.toContain('items');
    expect(supabaseSelectMock.mock.calls.map(call => call[0])).not.toContain('numismatic_item_profiles');
  });

  it('resolves a UUID-backed stamp domain and collection source pages', async () => {
    supabaseMaybeSingleMock.mockResolvedValue({
      id: 'album-2', canonical_id: 'ahg:collection:stamps:vol-ii', slug: 'vol-ii',
      title: 'Volume II', description: 'Unverified stamp drafts', status: 'published',
      domain_id: 'uuid-domain', sort_order: 2,
    });
    supabaseSelectMock.mockImplementation(async (table: string) => {
      if (table === 'domains') return [{ id: 'uuid-domain', slug: 'stamps', name: 'Stamps' }];
      if (table === 'media_assets') return [{ target_id: 'album-2', storage_path: 'pages/112.jpg', public_url: 'https://example.test/pages/112.jpg', alt_text: 'Volume II page 112', caption: 'Unresolved source page; identity unverified', sort_order: 0 }];
      return [];
    });
    const collection = await getCollectionBySlugFromSupabase('vol-ii');
    expect(collection).toMatchObject({ domainId: 'uuid-domain', domainSlug: 'stamps', domainName: 'Stamps', sourceMedia: [{ downloadUrl: 'https://example.test/pages/112.jpg', caption: 'Unresolved source page; identity unverified' }] });
    expect(supabaseSelectMock).toHaveBeenCalledWith('media_assets', expect.objectContaining({ target_kind: 'eq.collection', target_id: 'eq.album-2', order: 'sort_order.asc' }));
  });

  it('loads collection detail counts without downloading every item or profile', async () => {
    supabaseMaybeSingleMock.mockResolvedValue({
      id: 'collection-1',
      canonical_id: 'ahg:collection:coins:british',
      slug: 'british',
      title: 'British India',
      subtitle: null,
      description: 'desc',
      long_description: null,
      era_label: 'Colonial',
      country_code: 'IN',
      cover_image_path: 'hero.png',
      status: 'published',
      sort_order: 1,
      domain_id: 'domain-1',
    });

    const collection = await getCollectionBySlugFromSupabase('british');

    expect(collection).toMatchObject({ slug: 'british', itemCount: 2, estimatedWorth: 0 });
    expect(supabaseCountMock).toHaveBeenCalledWith('items', {
      collection_id: 'eq.collection-1', review_status: 'eq.published', visibility: 'eq.public',
    });
    expect(supabaseSelectMock.mock.calls.map(call => call[0])).not.toContain('items');
    expect(supabaseSelectMock.mock.calls.map(call => call[0])).not.toContain('numismatic_item_profiles');
  });
});
