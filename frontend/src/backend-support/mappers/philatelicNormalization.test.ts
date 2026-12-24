import { describe, it, expect } from 'vitest';
import { normalizeArchiveItem } from './normalizeArchiveItem';

describe('stamp preservation', () => {
  it('preserves raw observations and profile without promoting candidate dates', () => {
    const attributes = { candidate_metadata: { issue_date: '1948', theme: 'Birds' }, denomination: '2 anna' };
    const profile = { item_id: 'stamp', attributes: { observed_condition: 'used' } };
    const item = normalizeArchiveItem({ id: 'stamp', canonical_id: 'stamp', collection_id: 'album', domain_id: 'philately', item_type: 'stamp', title: 'Stamp', attributes, visibility: 'private', review_status: 'draft' }, { philatelicProfile: profile });
    expect(item.attributes).toEqual(attributes);
    expect(item.philatelicProfile).toEqual(profile);
    expect(item.sortYear).toBe(0);
    expect(item.visibility).toBe('private');
  });
});
