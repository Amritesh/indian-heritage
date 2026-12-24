import { describe, expect, it } from 'vitest';
import { filterPhilatelicCatalogue } from './philatelicFilters';

const drafts = [
  { id: 'vol-i-p001-r01', title: 'Gandhi', attributes: { album_id: 'vol-i', issue_date: null, issue_date_candidate: '1948-08-15', denomination: '12 annas', theme: 'People', type: 'single', condition_observation: 'Used' } },
  { id: 'uuid-2', canonical_id: 'vol-ii-p002-r02', title: 'Bird', attributes: { album_id: 'vol-ii', candidate_metadata: { issue_date_candidate: '1968-01-01', denomination: '15', theme: 'Birds', type: 'group', condition_observation: 'Mint', status: 'candidate_only' } } },
  { id: 'unknown', title: 'Unidentified', attributes: {} },
];

describe('filterPhilatelicCatalogue', () => {
  it('searches actual identifiers, titles and candidate attributes case-insensitively', () => {
    expect(filterPhilatelicCatalogue(drafts, { search: '  GANDHI  ' })).toEqual([drafts[0]]);
    expect(filterPhilatelicCatalogue(drafts, { search: 'VOL-II-P002' })).toEqual([drafts[1]]);
    expect(filterPhilatelicCatalogue(drafts, { search: 'birds' })).toEqual([drafts[1]]);
    expect(filterPhilatelicCatalogue(drafts, { search: '12 ANNAS' })).toEqual([drafts[0]]);
    expect(filterPhilatelicCatalogue(drafts, { search: 'missing' })).toEqual([]);
    expect(filterPhilatelicCatalogue(drafts, { search: '  ' })).toEqual(drafts);
  });
  it('combines grounded album, denomination, observation, type and theme filters', () => {
    expect(filterPhilatelicCatalogue(drafts, { album: 'VOL-II', denomination: '15', condition: 'mint', type: 'GROUP', theme: 'birds' })).toEqual([drafts[1]]);
    expect(filterPhilatelicCatalogue(drafts, { album: 'vol-i', theme: 'Birds' })).toEqual([]);
    expect(filterPhilatelicCatalogue(drafts, { denomination: '5' })).toEqual([]);
    expect(filterPhilatelicCatalogue(drafts, { condition: 'Used' })).toEqual([drafts[0]]);
  });

  it('does not certify candidate issue years and only includes them explicitly', () => {
    const dated = { id: 'dated', attributes: { issue_date: '1970-01-01', issue_date_candidate: '1948-01-01' } };
    const reference = { id: 'ref', attributes: { candidate_metadata: { release_date_candidates: [{ date: '2005-10-18' }] } } };
    const rows = [...drafts, dated, reference];
    expect(filterPhilatelicCatalogue(rows, { issueYear: 1948 })).toEqual([]);
    expect(filterPhilatelicCatalogue(rows, { issueYear: 1948, includeCandidateDates: true })).toEqual([drafts[0]]);
    expect(filterPhilatelicCatalogue(rows, { issueYear: 1970 })).toEqual([dated]);
    expect(filterPhilatelicCatalogue(rows, { issueYear: 2005, includeCandidateDates: true })).toEqual([reference]);
    expect(filterPhilatelicCatalogue(rows, { issueYear: 0, includeCandidateDates: true })).toEqual([]);
  });

  it('uses joined philatelic profile prices without treating conditional evidence as priced', () => {
    const profiles = [
      { item_id: drafts[0].id, attributes: { estimated_public_price_avg: 100, valuation: { status: 'verified', currency: 'INR' } } },
      { item_id: drafts[1].id, attributes: { valuation: { status: 'rough', currency: 'INR', range_inr: [10, 20], tentative: true } } },
      { item_id: drafts[2].id, attributes: { valuation: { status: 'unpriced', conditional_evidence: { range_inr: [100, 200] } } } },
    ];
    expect(filterPhilatelicCatalogue(drafts, { priceStatus: 'supported' }, profiles)).toEqual([drafts[0]]);
    expect(filterPhilatelicCatalogue(drafts, { priceStatus: 'asking' }, profiles)).toEqual([drafts[1]]);
    expect(filterPhilatelicCatalogue(drafts, { priceStatus: 'unpriced' }, profiles)).toEqual([drafts[2]]);
    expect(filterPhilatelicCatalogue(drafts, { priceStatus: 'supported' })).toEqual([]);
    const unsafe = [{ id: 'unsafe', attributes: { estimated_public_price_avg: 100, valuation: { status: 'verified', currency: 'INR', tentative: true } } }];
    expect(filterPhilatelicCatalogue(unsafe, { priceStatus: 'supported' })).toEqual([]);
    expect(filterPhilatelicCatalogue(unsafe, { priceStatus: 'unsupported' })).toEqual(unsafe);
  });

  it('searches enrichment fields but keeps reference dates opt-in and asking outside supported totals', () => {
    const enriched = [{ id: 'enriched', attributes: { catalogue_enrichment_v1: {
      schema_version: 1, title: 'Postal building', description: 'Commemorative design',
      fields: { denomination: '12 annas', issue_type: 'Commemorative', theme: 'Architecture', condition: 'Used', issue_date: '1947-08-15' },
      field_evidence: { issue_date: 'reference' },
      valuation: { status: 'conditional_asking', low_inr: 100, high_inr: 200 },
    } } }];
    expect(filterPhilatelicCatalogue(enriched, { search: 'postal building', theme: 'architecture', type: 'commemorative', condition: 'used', denomination: '12 annas' })).toEqual(enriched);
    expect(filterPhilatelicCatalogue(enriched, { issueYear: 1947 })).toEqual([]);
    expect(filterPhilatelicCatalogue(enriched, { issueYear: 1947, includeCandidateDates: true })).toEqual(enriched);
    expect(filterPhilatelicCatalogue(enriched, { priceStatus: 'asking' })).toEqual(enriched);
    expect(filterPhilatelicCatalogue(enriched, { priceStatus: 'supported' })).toEqual([]);
  });

  it('preserves records and returns a new array without reading evidence paths', () => {
    const row = Object.freeze({ id: 'safe', attributes: Object.freeze({ source_evidence: { source: { image_path: '/secret/crop.png' } } }) });
    expect(filterPhilatelicCatalogue([row], { search: 'secret' })).toEqual([]);
    const result = filterPhilatelicCatalogue(drafts);
    expect(result).not.toBe(drafts);
    expect(result[0]).toBe(drafts[0]);
  });
});
