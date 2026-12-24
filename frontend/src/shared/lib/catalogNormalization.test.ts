import { describe, expect, it } from 'vitest';
import {
  buildCanonicalKeywords,
  buildCanonicalTags,
  canonicalizeMint,
  canonicalizeRulerOrIssuer,
  slugifyTag,
} from '@/shared/lib/catalogNormalization';

describe('catalog normalization', () => {
  it('canonicalizes ruler aliases into a single label', () => {
    expect(canonicalizeRulerOrIssuer('George V, King Emperor')).toBe('George V');
    expect(canonicalizeRulerOrIssuer('George V (British India)')).toBe('George V');
    expect(canonicalizeRulerOrIssuer('Muhammad bin Tughluq')).toBe('Muhammad bin Tughlaq');
  });

  it('falls back to stable ruler labels for composite princely-state strings', () => {
    expect(
      canonicalizeRulerOrIssuer('Maharaja Ram Singh II (Jaipur State) in the name of Queen Victoria'),
    ).toBe('Ram Singh II');
    expect(
      canonicalizeRulerOrIssuer('Mir Mahbub Ali Khan II, Nizam of Hyderabad'),
    ).toBe('Mir Mahboob Ali Khan');
  });

  it.each([
    ['Muhammad bin Tughlaq', 'Muhammad bin Tughlaq'],
    ['Muhammad-bin-Tughluq', 'Muhammad bin Tughlaq'],
    ['Mir Mahboob Ali Khan', 'Mir Mahboob Ali Khan'],
    ['Mir Mahbub Ali Khan', 'Mir Mahboob Ali Khan'],
    ['Ghiyath-al-din Tughluq', 'Ghiyath al-Din Tughlaq'],
    ['Ghiyath al-Din Tughluq I', 'Ghiyath al-Din Tughlaq'],
    ['Ghiyath al-Din Tughlaq', 'Ghiyath al-Din Tughlaq'],
  ])('keeps the admin ruler label stable for %s', (input, expected) => {
    expect(canonicalizeRulerOrIssuer(input)).toBe(expected);
    expect(canonicalizeRulerOrIssuer(expected)).toBe(expected);
  });

  it('keeps public normalization separate from the admin compatibility contract', async () => {
    const publicCatalog = await import('./catalogCanonicalization');
    expect(publicCatalog.canonicalizeRulerOrIssuer('Mir Mahbub Ali Khan')).toBe('Mir Mahbub Ali Khan');
    expect(publicCatalog.buildCanonicalTags({
      culture: 'British India',
      rulerOrIssuer: 'George V',
      denomination: 'One Rupee',
      mintOrPlace: 'Bombay',
    })).toEqual(['British India', 'George V', 'Bombay', 'One Rupee']);
  });

  it('canonicalizes mint aliases and produces stable slugs', () => {
    expect(canonicalizeMint('Bombay Mint')).toBe('Bombay');
    expect(slugifyTag('Muhammad bin Tughlaq')).toBe('muhammad-bin-tughlaq');
  });

  it('builds canonical tags without duplicate ruler variants', () => {
    const tags = buildCanonicalTags({
      culture: 'British India',
      rulerOrIssuer: 'George V, King Emperor',
      denomination: 'One Rupee',
      mintOrPlace: 'Bombay Mint',
      materials: ['silver'],
    });

    expect(tags).toEqual(['British India', 'George V', 'One Rupee', 'Bombay', 'Silver']);
    expect(buildCanonicalKeywords(tags)).toContain('george');
  });
});
