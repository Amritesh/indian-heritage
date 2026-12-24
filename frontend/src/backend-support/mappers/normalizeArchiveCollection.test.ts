import { describe, expect, it } from 'vitest';
import { normalizeArchiveCollection } from './normalizeArchiveCollection';

describe('normalizeArchiveCollection', () => {
  it('turns existing gs covers into browser media without changing source records', () => {
    const row = { id: 'british', canonical_id: 'ahg:collection:british', slug: 'british', title: 'British India', description: '', status: 'published', sort_order: 1, cover_image_path: 'gs://indian-heritage-gallery-bucket/images/british/page-10-11/coin_1.png' };
    const collection = normalizeArchiveCollection(row);
    const expected = 'https://firebasestorage.googleapis.com/v0/b/indian-heritage-gallery-bucket/o/images%2Fbritish%2Fpage-10-11%2Fcoin_1.png?alt=media';
    expect(collection.heroImage).toBe(expected);
    expect(collection.thumbnailImage).toBe(expected);
    expect(row.cover_image_path).toMatch(/^gs:\/\//);
  });
});
