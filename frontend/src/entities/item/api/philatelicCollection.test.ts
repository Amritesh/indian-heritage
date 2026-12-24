import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ select: vi.fn(), single: vi.fn() }));
vi.mock('@/shared/services/supabase', () => ({ supabaseSelect: mocks.select, supabaseMaybeSingle: mocks.single }));
import { getCollectionItemsFromSupabase } from './itemService.supabase';

describe('philatelic collection integration', () => {
  beforeEach(() => {
    mocks.select.mockReset(); mocks.single.mockReset();
    mocks.single.mockResolvedValue({ id: 'album', slug: 'album', title: 'Album' });
    mocks.select.mockImplementation(async (table: string) => {
      if (table === 'items') return [
        { id: 'stamp', canonical_id: 'stamp', domain_id: 'philately', review_status: 'published', visibility: 'public', collection_id: 'album', item_type: 'stamp', title: 'Stamp', attributes: { denomination: '2 anna', candidate_metadata: { issue_date: '1948' } } },
        { id: 'coin', canonical_id: 'coin', domain_id: 'numismatics', review_status: 'published', visibility: 'public', collection_id: 'album', item_type: 'coin', title: 'Coin', attributes: {} },
      ];
      if (table === 'philatelic_item_profiles') return [{ item_id: 'stamp', attributes: { observed_condition: 'used' } }];
      return [];
    });
  });
  it('bounds homepage preview rows before hydrating media and profiles', async () => {
    await getCollectionItemsFromSupabase('album', undefined, 3);
    expect(mocks.select).toHaveBeenCalledWith('items', expect.objectContaining({ limit: 3 }));
  });
  it('joins stamp observations before filtering while leaving coins unchanged', async () => {
    const result = await getCollectionItemsFromSupabase('album', { denomination: '2 anna', condition: 'used' });
    expect(result.map(item => item.id)).toEqual(['stamp', 'coin']);
    expect(result[0].philatelicProfile?.attributes?.observed_condition).toBe('used');
    expect(result[0].attributes?.denomination).toBe('2 anna');
    expect((await getCollectionItemsFromSupabase('album', { denomination: '1 anna' })).map(item => item.id)).toEqual(['coin']);
  });
  it('does not promote candidate dates without explicit opt-in', async () => {
    expect((await getCollectionItemsFromSupabase('album', { issueYear: 1948 })).map(item => item.id)).toEqual(['coin']);
    expect((await getCollectionItemsFromSupabase('album', { issueYear: 1948, includeCandidateDates: true })).map(item => item.id)).toEqual(['stamp', 'coin']);
  });
  it('retains public/published query gates and refuses an unpublished collection', async () => {
    await getCollectionItemsFromSupabase('album');
    expect(mocks.select).toHaveBeenCalledWith('items', expect.objectContaining({ review_status: 'eq.published', visibility: 'eq.public' }));
    expect(mocks.single).toHaveBeenCalledWith('collections', expect.objectContaining({ status: 'eq.published' }));
    mocks.single.mockResolvedValue(null);
    expect(await getCollectionItemsFromSupabase('album')).toEqual([]);
  });
});
