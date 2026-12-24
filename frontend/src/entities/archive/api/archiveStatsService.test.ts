import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getArchivePublicStatsFromSupabase } from './archiveStatsService';
import { supabaseCount, supabaseSelect } from '@/shared/services/supabase';
vi.mock('@/shared/config/supabase', () => ({ hasSupabaseEnv: true }));
vi.mock('@/shared/services/supabase', () => ({ supabaseCount: vi.fn(), supabaseSelect: vi.fn() }));

describe('public archive stats', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(supabaseCount).mockResolvedValue(15);
    vi.mocked(supabaseSelect).mockImplementation(async (table, query) => {
      if (table === 'items') return query?.select === 'id' ? [{ id: 'public-coin' }, { id: 'public-stamp' }] : [];
      if (table === 'numismatic_item_profiles') return [{ item_id: 'public-coin', estimated_public_price_min: 100, estimated_public_price_max: 200 }];
      if (table === 'philatelic_item_profiles') return [{ item_id: 'public-stamp', attributes: { currency: 'INR', valuation_status: 'supported', estimated_public_price_avg: 500 } }];
      return [];
    });
  });
  it('treats missing profile attributes as unpriced', async () => {
    vi.mocked(supabaseSelect).mockImplementation(async (table, query) => {
      if (table === 'items') return query?.select === 'id' ? [{ id: 'public-stamp' }] : [];
      if (table === 'philatelic_item_profiles') return [{ item_id: 'public-stamp', attributes: null }];
      return [];
    });
    expect((await getArchivePublicStatsFromSupabase())?.totalWorth).toBe(0);
  });
  it('prefers the stored positive numismatic average like the backend', async () => {
    vi.mocked(supabaseSelect).mockImplementation(async (table, query) => {
      if (table === 'items') return query?.select === 'id' ? [{ id: 'public-note' }] : [];
      if (table === 'numismatic_item_profiles') return [{ item_id: 'public-note', estimated_public_price_min: 100, estimated_public_price_max: 200, attributes: { estimated_public_price_avg: 175 } }];
      return [];
    });
    expect(await getArchivePublicStatsFromSupabase()).toMatchObject({ totalWorth: 175 });
    expect(supabaseSelect).toHaveBeenCalledWith('numismatic_item_profiles', {
      select: 'item_id,estimated_public_price_min,estimated_public_price_max,attributes', item_id: 'in.(public-note)',
    });
  });

  it.each([undefined, 0, -10, 'not-a-price'])('keeps the legacy midpoint for invalid stored average %s', async (avg) => {
    vi.mocked(supabaseSelect).mockImplementation(async (table, query) => {
      if (table === 'items') return query?.select === 'id' ? [{ id: 'public-coin' }] : [];
      if (table === 'numismatic_item_profiles') return [{ item_id: 'public-coin', estimated_public_price_min: 100, estimated_public_price_max: 200, attributes: { estimated_public_price_avg: avg } }];
      return [];
    });
    expect((await getArchivePublicStatsFromSupabase())?.totalWorth).toBe(150);
  });

  it('does not synthesize stamp midpoints or include unsupported dealer asking prices', async () => {
    vi.mocked(supabaseSelect).mockImplementation(async (table, query) => {
      if (table === 'items') return query?.select === 'id' ? [{ id: 'stamp' }] : [];
      if (table === 'philatelic_item_profiles') return [
        { item_id: 'stamp', attributes: { estimated_public_price_min: 100, estimated_public_price_max: 200, valuation: { currency: 'INR', status: 'verified' } } },
        { item_id: 'stamp', attributes: { estimated_public_price_avg: 500, valuation: { currency: 'INR', status: 'unverified', range_inr: [400, 600] } } },
      ];
      return [];
    });
    expect((await getArchivePublicStatsFromSupabase())?.totalWorth).toBe(0);
  });

  it('counts published albums only', async () => {
    await getArchivePublicStatsFromSupabase();
    expect(supabaseCount).toHaveBeenCalledWith('collections', { select: 'id', status: 'eq.published' });
  });
  it('adds supported explicit INR stamp averages to the unchanged legacy coin midpoint', async () => {
    expect((await getArchivePublicStatsFromSupabase())?.totalWorth).toBe(650);
    expect(supabaseSelect).toHaveBeenCalledWith('items', { select: 'id', review_status: 'eq.published', visibility: 'eq.public' });
    expect(supabaseSelect).toHaveBeenCalledWith('philatelic_item_profiles', {
      select: 'item_id,attributes', item_id: 'in.(public-coin,public-stamp)',
    });
  });
});
