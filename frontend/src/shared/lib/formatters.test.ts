import { describe, expect, it } from 'vitest';
import { gsUrlToHttps } from './formatters';
import { buildFirebaseMediaUrl, parseGsUrl } from './storage';

describe('storage media URLs', () => {
  it('rejects incomplete gs URLs instead of passing them to an image', () => {
    for (const value of ['gs://', 'gs://bucket', 'gs:///image.png', 'gs://bucket/', 'gs://bad bucket/image.png']) {
      expect(gsUrlToHttps(value)).toBe('');
      expect(buildFirebaseMediaUrl(value)).toBe('');
      expect(parseGsUrl(value)).toBeNull();
    }
  });
  it('encodes valid object paths and preserves HTTPS URLs', () => {
    expect(gsUrlToHttps('gs://archive-bucket/pages/front image.png')).toBe('https://firebasestorage.googleapis.com/v0/b/archive-bucket/o/pages%2Ffront%20image.png?alt=media');
    expect(gsUrlToHttps('https://example.org/image.png')).toBe('https://example.org/image.png');
  });
});
