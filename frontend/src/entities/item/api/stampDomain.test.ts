import { describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ select: vi.fn(), single: vi.fn() }));
vi.mock('@/shared/services/supabase', () => ({ supabaseSelect: mocks.select, supabaseMaybeSingle: mocks.single }));
import { getDomainItemsFromSupabase } from './itemService.supabase';

describe('unified stamps domain', () => {
  it('resolves canonical stamps and joins all published albums with metadata filtering', async () => {
    mocks.single.mockResolvedValue({ id: 'stamp-domain' });
    mocks.select.mockImplementation(async (table: string) => {
      if (table === 'collections') return ['a', 'b', 'c'].map(id => ({ id, slug: id, title: id }));
      if (table === 'items') return ['a', 'b', 'c'].map(id => ({ id, canonical_id: id, domain_id: 'stamp-domain', collection_id: id, item_type: 'stamp', title: id, review_status: 'published', visibility: 'public', attributes: { candidate_metadata: { denomination: '2 anna', theme: 'Birds', type: 'Commemorative' } } }));
      if (table === 'philatelic_item_profiles') return [{ item_id: 'b', attributes: { observed_condition: 'used' } }];
      return [];
    });
    const items = await getDomainItemsFromSupabase('stamps', { search: 'Birds' });
    expect(items.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(items[1].philatelicProfile?.attributes?.observed_condition).toBe('used');
    expect(mocks.single).toHaveBeenCalledWith('domains', expect.objectContaining({ slug: 'eq.stamps' }));
    expect(mocks.select).toHaveBeenCalledWith('collections', expect.objectContaining({ domain_id: 'eq.stamp-domain', status: 'eq.published' }));
    expect(mocks.select).toHaveBeenCalledWith('items', expect.objectContaining({ collection_id: 'in.(a,b,c)', review_status: 'eq.published', visibility: 'eq.public' }));
    expect((await getDomainItemsFromSupabase('stamps', { condition: 'used' })).map(item => item.id)).toEqual(['b']);
  });
});
