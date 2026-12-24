import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getArchivePublicStatsFromApi } from './archiveStatsClient';
import { getArchivePublicStatsFromSupabase } from './archiveStatsService';
vi.mock('./archiveStatsService', () => ({ getArchivePublicStatsFromSupabase: vi.fn() }));
const current = { items: 6360, collections: 19, materials: 141, totalWorth: 7016300.5 };
describe('archiveStatsClient', () => {
  beforeEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });
  it('uses published recalculated totals without repeated catalogue scans', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => current });
    vi.stubGlobal('fetch', fetchMock);
    await expect(getArchivePublicStatsFromApi()).resolves.toEqual(current);
    expect(fetchMock).toHaveBeenCalledWith('/archive-stats-20261224-v1.json');
    expect(getArchivePublicStatsFromSupabase).not.toHaveBeenCalled();
  });
  it.each([404, 503])('falls back on HTTP %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }));
    vi.mocked(getArchivePublicStatsFromSupabase).mockResolvedValue(current);
    await expect(getArchivePublicStatsFromApi()).resolves.toEqual(current);
  });
  it('falls back on invalid JSON shape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ error: 'missing' }) }));
    vi.mocked(getArchivePublicStatsFromSupabase).mockResolvedValue(current);
    await expect(getArchivePublicStatsFromApi()).resolves.toEqual(current);
  });
  it('falls back on HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } }));
    vi.mocked(getArchivePublicStatsFromSupabase).mockResolvedValue(current);
    await expect(getArchivePublicStatsFromApi()).resolves.toEqual(current);
  });
  it('surfaces unavailable data rather than fabricating zero totals', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network unavailable')));
    vi.mocked(getArchivePublicStatsFromSupabase).mockResolvedValue(null);
    await expect(getArchivePublicStatsFromApi()).rejects.toThrow('Network unavailable');
  });
});
