import { describe, expect, it } from 'vitest';
import { isMedalsDomain, readMedalCatalogue, matchesMedalCategory, readMedalResearch } from './medalCatalogue';
import { scoreSearchResults } from './search';
import type { ItemRecord } from '@/entities/item/model/types';
function categoryAttributes(category: unknown, overrides: Record<string, unknown> = {}) {
  return { medal_catalogue_v1: {
    schema_version: 1, category,
    sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=1', page_number: 1 }],
    claims: [{ field: 'category', value: category, claim_type: 'source_reported', source_ids: ['p1'] }],
    critic: { caption_binding: 'supported', unsupported_fields: [] },
    ...overrides,
  } };
}
describe('medal catalogue attributes', () => {
  it('groups source-reported descriptive medals without rewriting retained classification', () => {
    const attributes = categoryAttributes('Source-reported war medal for long service and good conduct');
    expect(matchesMedalCategory(attributes, 'medal')).toBe(true);
    expect(matchesMedalCategory(attributes, 'token')).toBe(false);
    expect(matchesMedalCategory(attributes, 'memorial')).toBe(false);
    expect(readMedalResearch(attributes).fields[0].value).toBe('Source-reported war medal for long service and good conduct');
  });
  it.each([
    ['Source-reported temperance medal', 'medal'],
    ['Source-reported medal', 'medal'],
    ['Source-reported miniature medal', 'medal'],
    ['Source-reported: miniature medal', 'medal'],
    ['Source-reported coronation medal', 'medal'],
    ['Source-reported civilian medal', 'medal'],
    ['Source-reported military decoration', 'medal'],
    ['Source-reported miniature token', 'token'],
    ['Source-reported token', 'token'],
    ['Source-reported memorial plaque (medallion)', 'memorial'],
    ['Military decoration (source-reported)', 'medal'],
    ['Source-reported: Victory Medal', 'medal'],
    ['Victory Medal (source-reported)', 'medal'],
  ] as const)('groups retained classification %s as %s only', (classification, category) => {
    const attributes = categoryAttributes(classification);
    for (const selector of ['medal', 'token', 'memorial'] as const) {
      expect(matchesMedalCategory(attributes, selector)).toBe(selector === category);
    }
  });
  it.each(['Token/Medal (source-reported)', 'Source-reported: Token/Medal', 'Medallion (source-reported)', 'Source-reported I.G.S.M.', 'other_object', 'Recruiting badge (source-reported)', 'not a medal', 'medal-like object'])('does not force ambiguous or unclassified %s into a selector', classification => {
    for (const selector of ['medal', 'token', 'memorial'] as const) {
      expect(matchesMedalCategory(categoryAttributes(classification), selector)).toBe(false);
    }
  });
  it.each([
    { schema_version: 2 }, { schema_version: '1' }, { schema_version: undefined },
    { claims: [] },
    { claims: [{ field: 'category', value: 'different', claim_type: 'source_reported', source_ids: ['p1'] }] },
    { claims: [{ field: 'category', value: 'medal', claim_type: 'inferred', source_ids: ['p1'] }] },
    { claims: [{ field: 'category', value: 'medal', claim_type: 'source_reported', source_ids: ['p1', 'missing'] }] },
    { sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=2', page_number: 1 }] },
    { critic: { caption_binding: 'unsupported' } },
    { critic: { caption_binding: 'supported', unsupported_fields: ['category'] } },
    { critic: { caption_binding: 'supported', unsupported_fields: 'category' } },
  ])('fails category filtering closed for ineligible research %j', overrides => {
    const attributes = categoryAttributes('medal', overrides);
    expect(matchesMedalCategory(attributes, 'medal')).toBe(false);
    expect(matchesMedalCategory(attributes)).toBe(true);
  });
  it.each(['supported', 'uncertain'] as const)('groups eligible categories without upgrading %s caption evidence', caption_binding => {
    const attributes = categoryAttributes('Source-reported miniature medal', {
      critic: { caption_binding, unsupported_fields: [] },
    });
    const before = structuredClone(attributes);
    expect(matchesMedalCategory(attributes, 'medal')).toBe(true);
    const research = readMedalResearch(attributes);
    expect(research.binding).toBe(caption_binding === 'supported');
    expect(research.fields[0].value).toBe('Source-reported miniature medal');
    expect(research.fields[0].evidence).toBe(caption_binding === 'supported'
      ? 'Source-reported · not authenticated'
      : 'Unconfirmed caption association · not authenticated');
    expect(attributes).toEqual(before);
  });
  it('uses resolved domain identity, never collection names', () => {
    expect(isMedalsDomain({ domainId: '784c3978-7768-4556-bb34-00d259e7937b' })).toBe(true);
    expect(isMedalsDomain({ domainSlug: 'medals-tokens' })).toBe(true);
    expect(isMedalsDomain({ domainId: 'coins', domainSlug: 'medal-looking-name' })).toBe(false);
  });
  it('reads flexible observed fields without valuation promotion', () => {
    const raw = { medal_catalogue_v1: { category: 'token', issuer: { literal: 'Municipal Board' }, year: 1911, ribbon: ['red', 'blue'], inscriptions: { obverse: 'JUBILEE' }, valuation: { estimated_value: null } } };
    const fields = readMedalCatalogue(raw);
    expect(fields?.issuer).toBe('Municipal Board');
    expect(fields?.year).toBe('1911');
    expect(fields?.ribbon).toBe('red; blue');
    expect(fields?.inscriptions).toContain('JUBILEE');
    expect(raw.medal_catalogue_v1.valuation.estimated_value).toBeNull();
    expect(matchesMedalCategory(raw, 'token')).toBe(false);
    expect(matchesMedalCategory(categoryAttributes('token'), 'token')).toBe(true);
    expect(matchesMedalCategory(raw, 'medal')).toBe(false);
    expect(matchesMedalCategory({}, 'medal')).toBe(false);
  });
  it('requires matching claim values, recognized evidence kinds and every source binding', () => {
    const catalogue = { schema_version: 1, year: '1911', sources: [{ source_id: 'p1', url: 'https://example.com/a#page=1', page_number: 1 }], critic: { caption_binding: 'supported' } };
    for (const claim of [
      { field: 'year', value: '1912', claim_type: 'source_reported', source_ids: ['p1'] },
      { field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['missing'] },
      { field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1', 'missing'] },
      { field: 'year', value: '1911', claim_type: 'source_reported', source_ids: [] },
      { field: 'year', value: '1911', claim_type: 'fabricated', source_ids: ['p1'] },
    ]) expect(readMedalResearch({ medal_catalogue_v1: { ...catalogue, claims: [claim] } }).fields).toHaveLength(0);
    const claims = [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }];
    expect(readMedalResearch({ medal_catalogue_v1: { ...catalogue, claims } }).fields[0].evidence).toBe('Source-reported · not authenticated');
    expect(readMedalResearch({ medal_catalogue_v1: { ...catalogue, claims, critic: null } }).fields[0].evidence).toContain('Unconfirmed');
  });
  it('rejects claims whose flattened display text matches but retained values differ', () => {
    const source = { source_id: 'p1', url: 'https://example.com/album.pdf#page=1', page_number: 1 };
    for (const [value, claimed] of [[{ obverse: 'JUBILEE' }, { reverse: 'JUBILEE' }], ['1911', 1911], [['red', 'blue'], 'red; blue']]) {
      expect(readMedalResearch({ medal_catalogue_v1: { schema_version: 1, inscriptions: value, sources: [source], claims: [{ field: 'inscriptions', value: claimed, claim_type: 'visual_observation', source_ids: ['p1'] }] } }).fields).toHaveLength(0);
    }
  });
  it.each(['javascript:alert(1)', 'https://', 'https://example.com:bad', '//example.com', 'data:text/html,test'])('rejects unsafe or malformed source URL %s', url => {
    expect(readMedalResearch({ medal_catalogue_v1: { schema_version: 1, sources: [{ source_id: 'p1', url, page_number: 1 }] } }).sources[0].url).toBe('');
  });
  it.each([undefined, null, '1', 0, 2])('does not unlock research from unsupported schema %j', schema_version => {
    const research = readMedalResearch({ medal_catalogue_v1: {
      schema_version, year: '1911', sources: [{ source_id: 'p1', url: 'https://example.com/a#page=1', page_number: 1 }],
      claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }], critic: { caption_binding: 'supported' },
    } });
    expect(research.fields).toHaveLength(0);
    expect(research.sources).toHaveLength(0);
    expect(research.binding).toBe(false);
  });
  it.each([
    { url: 'javascript:alert(1)', page_number: 1 },
    { url: 'https://', page_number: 1 },
    { url: 'https://user:pass@example.com/a#page=1', page_number: 1 },
    { url: 'https://example.com/a#page=2', page_number: 1 },
    { url: 'https://example.com/a', page_number: 1 },
    { url: 'https://example.com/a#page=1', page_number: 0 },
    { url: 'https://example.com/a#page=1', page_number: '1' },
    { url: 'https://example.com/a#page=1' },
    { url: 'https://example.com/a#page=1&page=2', page_number: 1 },
    { url: 'https://example.com/a#page=1\n', page_number: 1 },
    { url: 'https://example.com\\evil/a#page=1', page_number: 1 },
  ])('cannot unlock claims with an unsafe or inconsistent source %j', source => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911',
      sources: [{ source_id: 'p1', ...source }], critic: { caption_binding: 'supported' },
      claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }],
    } });
    expect(research.fields).toHaveLength(0);
    expect(research.sources[0].url).toBe('');
  });
  it('rejects ambiguous duplicate source IDs rather than choosing a convenient source', () => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911',
      sources: [1, 2].map(page => ({ source_id: 'p1', page_number: page, url: `https://example.com/a#page=${page}` })),
      critic: { caption_binding: 'supported' }, claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }],
    } });
    expect(research.fields).toHaveLength(0);
  });
  it.each(['http', 'https'])('accepts safe %s sources with exact page fragments', protocol => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911',
      sources: [{ source_id: 'p1', page_number: 1, url: `${protocol}://example.com/a#page=1` }],
      critic: { caption_binding: 'supported' }, claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }],
    } });
    expect(research.fields).toHaveLength(1);
  });
  it.each(['supported', 'uncertain'])('rejects critic unsupported_fields even with %s binding', caption_binding => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911', ribbon: 'red',
      sources: [{ source_id: 'p1', page_number: 1, url: 'https://example.com/a#page=1' }],
      critic: { caption_binding, unsupported_fields: ['year'] },
      claims: ['year', 'ribbon'].map(field => ({ field, value: field === 'year' ? '1911' : 'red', claim_type: 'visual_observation', source_ids: ['p1'] })),
    } });
    expect(research.fields.map(field => field.field)).toEqual(['ribbon']);
  });
  it.each([null, 'year', [7], { year: true }])('fails closed for malformed critic exclusions %j', unsupported_fields => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911',
      sources: [{ source_id: 'p1', page_number: 1, url: 'https://example.com/a#page=1' }],
      critic: { caption_binding: 'supported', unsupported_fields },
      claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }],
    } });
    expect(research.fields).toHaveLength(0);
  });
  it('rejects field claims for explicitly unsupported caption binding', () => {
    const research = readMedalResearch({ medal_catalogue_v1: { schema_version: 1, year: '1911',
      sources: [{ source_id: 'p1', page_number: 1, url: 'https://example.com/a#page=1' }],
      critic: { caption_binding: 'unsupported' }, claims: [{ field: 'year', value: '1911', claim_type: 'source_reported', source_ids: ['p1'] }],
    } });
    expect(research.fields).toHaveLength(0);
    expect(research.sources[0].excerpt).toBe('');
  });
  it('searches album attributes even when indexed text is absent', () => {
    const item = { title: 'Object', subtitle: '', description: '', period: '', location: '', collectionName: '', metadata: {}, searchKeywords: [], tags: [], searchText: '', attributes: { medal_catalogue_v1: { event: 'Coronation', issuer: 'Municipal Board', year: 1911, ribbon: 'red blue', inscriptions: { reverse: 'JUBILEE' } } } } as unknown as ItemRecord;
    for (const term of ['Coronation', 'Municipal', '1911', 'blue', 'JUBILEE']) expect(scoreSearchResults([item], term)).toHaveLength(1);
  });
});
