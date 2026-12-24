import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ items: vi.fn() }));
vi.mock('@/shared/config/supabase', () => ({ hasSupabaseEnv: true }));
vi.mock('./itemService.supabase', () => ({ getCollectionItemsBySlugFromSupabase: mocks.items }));
import { getCollectionItemsPage } from './itemService';
describe('medal collection pagination', () => {
  beforeEach(() => mocks.items.mockResolvedValue(['medal', 'token', 'token'].map((category, i) => ({ id: String(i), title: String(i), tags: [], searchKeywords: [], metadata: {}, attributes: { medal_catalogue_v1: {
    schema_version: 1, category, event: 'Jubilee',
    sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=1', page_number: 1 }],
    claims: [{ field: 'category', value: category, claim_type: 'source_reported', source_ids: ['p1'] }],
    critic: { caption_binding: 'supported', unsupported_fields: [] },
  } } }))));
  it('combines retained-field search with descriptive grouping before pagination', async () => {
    const categories = ['Source-reported war medal for long service and good conduct', 'Source-reported miniature token', 'Source-reported memorial plaque (medallion)', 'Source-reported miniature medal'];
    const items = await mocks.items();
    mocks.items.mockResolvedValue(categories.map((category, index) => ({
      ...items[0], id: String(index), title: `Object ${index}`,
      attributes: { medal_catalogue_v1: {
        ...items[0].attributes.medal_catalogue_v1, category,
        claims: [{ field: 'category', value: category, claim_type: 'source_reported', source_ids: ['p1'] }],
      } },
    })));
    const params = { collectionSlug: 'indian-medals-memorials-tokens-vol-iv', medalCategory: 'medal' as const, search: 'Jubilee', limit: 1, sort: 'title' as const };
    const first = await getCollectionItemsPage(params);
    expect(first.items.map(item => item.id)).toEqual(['0']);
    expect(first.total).toBe(2);
    expect(first.hasMore).toBe(true);
    const second = await getCollectionItemsPage(params, first.cursor);
    expect(second.items.map(item => item.id)).toEqual(['3']);
    expect(second.hasMore).toBe(false);
    expect(second.total).toBe(2);
    expect((await getCollectionItemsPage({ ...params, search: 'nonexistent' })).total).toBe(0);
    expect((await getCollectionItemsPage({ ...params, medalCategory: undefined, limit: 20 })).total).toBe(4);
  });
  it('applies classification before pagination and counts all matches', async () => {
    const params = { collectionSlug: 'indian-medals-memorials-tokens-vol-iv', medalCategory: 'token' as const, limit: 1, sort: 'title' as const };
    const first = await getCollectionItemsPage(params);
    expect(first.items.map(i => i.id)).toEqual(['1']);
    expect(first.total).toBe(2);
    expect(first.hasMore).toBe(true);
    expect((await getCollectionItemsPage(params, first.cursor)).items.map(i => i.id)).toEqual(['2']);
  });
});
