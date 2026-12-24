import { describe, expect, it } from 'vitest';
import { readMedalPriceReference } from './medalValuation';

const comparable = {
  url: 'https://example.com/auction/lot-42', title: 'Auction lot 42', amount: 1250.5,
  currency: 'GBP', evidence_kind: 'realised_single_lot', quoted_text: 'Sold for £1,250.50',
  lot_description: 'A commemorative medal', sale_date: '2024-05-15',
};
const reference = {
  schema_version: 1, status: 'reference_only', comparables: [comparable],
  basis: 'Similar type only; specimen match unverified.', included_in_supported_total: false,
};

const askingComparable = {
  url: 'https://example.com/dealer/medal', title: 'Dealer medal listing', amount: 300,
  currency: 'GBP', evidence_kind: 'dealer_asking_single', quoted_text: 'Price £300',
  lot_description: 'Single commemorative medal offered by a dealer', observed_at: '2026-11-07T12:30:00Z',
};

describe('readMedalPriceReference', () => {
  it('reads an indicative GBP range from the extrema of mixed reference evidence', () => {
    const ranged = { ...reference, comparables: [comparable, askingComparable], low_gbp: 300, high_gbp: 1250.5 };
    expect(readMedalPriceReference({ medal_price_reference_v1: ranged })).toEqual(ranged);
  });
  it.each([
    { low_gbp: 300 }, { high_gbp: 1250.5 },
    { low_gbp: 0, high_gbp: 1250.5 }, { low_gbp: -300, high_gbp: 1250.5 },
    { low_gbp: '300', high_gbp: 1250.5 }, { low_gbp: null, high_gbp: 1250.5 },
    { low_gbp: NaN, high_gbp: 1250.5 }, { low_gbp: 300, high_gbp: Infinity },
    { low_gbp: 1250.5, high_gbp: 300 }, { low_gbp: 299, high_gbp: 1250.5 },
    { low_gbp: 300, high_gbp: 1251 }, { low_gbp: 500, high_gbp: 1000 },
  ])('rejects malformed or non-evidence-derived ranges %j', range => {
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables: [comparable, askingComparable], ...range } })).toBeNull();
  });
  it('accepts a single-comparable point range', () => {
    const ranged = { ...reference, comparables: [askingComparable], low_gbp: 300, high_gbp: 300 };
    expect(readMedalPriceReference({ medal_price_reference_v1: ranged })).toEqual(ranged);
  });
  it('reads a dated dealer asking reference without inventing a sale date', () => {
    const askingReference = { ...reference, comparables: [askingComparable] };
    expect(readMedalPriceReference({ medal_price_reference_v1: askingReference })).toEqual(askingReference);
  });
  it.each([
    ...[undefined, null, '', ' ', {}, 'yesterday', '2026-11-07', '2026-02-30T12:30:00Z', '2026-11-07T25:30:00Z'].map(observed_at => ({ ...askingComparable, observed_at })),
    ...[null, '', ' ', {}, '2026-02-30', 'yesterday'].map(sale_date => ({ ...askingComparable, sale_date })),
    { ...comparable, observed_at: 'invalid' },
    { ...comparable, sale_date: '2024-02-30' },
  ])('rejects malformed comparable dates %j', source => {
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables: [source] } })).toBeNull();
  });
  it('preserves optional valid asking sale dates and realised observation timestamps', () => {
    const comparables = [{ ...askingComparable, sale_date: '2026-11-01' }, { ...comparable, observed_at: askingComparable.observed_at }];
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables } })).toEqual({ ...reference, comparables });
  });
  it.each([
    null, [], 'broken', {},
    ...[0, -1, true, false, '1250.5', NaN, Infinity, -Infinity].map(amount => ({ ...comparable, amount })),
    ...['USD', 'gbp', undefined].map(currency => ({ ...comparable, currency })),
    ...['asking_price', 'realised_group_lot', undefined, ['realised_single_lot'], ['dealer_asking_single'], { toString: () => 'dealer_asking_single' }].map(evidence_kind => ({ ...comparable, evidence_kind })),
    ...['title', 'quoted_text', 'lot_description', 'sale_date'].flatMap(field =>
      ['', '   ', null, {}].map(value => ({ ...comparable, [field]: value }))),
    ...['http://example.com/lot', 'javascript:alert(1)', 'data:text/html,x', '//example.com/lot',
      'https://user:password@example.com/lot', 'https://localhost/lot', 'https://127.0.0.1/lot',
      'https://10.0.0.1/lot', 'https://192.168.1.1/lot', 'https://172.16.0.1/lot',
      'https://[::1]/lot', 'https://auction.local/lot', 'https://auction.internal/lot',
      'https://example.com\\\u0000/lot', 'not a url'].map(url => ({ ...comparable, url })),
  ])('withholds a reference containing an unsafe or unsupported comparable %j', source => {
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables: [source] } })).toBeNull();
  });
  it('rejects mixed valid and malformed evidence instead of laundering the bad entry', () => {
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables: [comparable, { ...comparable, amount: true }] } })).toBeNull();
  });
  it('never falls back to a generic coin price', () => {
    expect(readMedalPriceReference({ price: 1250.5, coin_price_reference_v1: reference, valuation: reference })).toBeNull();
  });
  it('reads multiple references without summing their amounts or leaking specimen estimates', () => {
    const second = { ...comparable, amount: 500, url: 'https://example.com/auction/lot-43' };
    expect(readMedalPriceReference({ medal_price_reference_v1: { ...reference, comparables: [comparable, second], estimated_value: 1750.5 } })).toEqual({ ...reference, comparables: [comparable, second] });
  });
  it.each([
    undefined, null, [], 'broken', {},
    { ...reference, schema_version: '1' }, { ...reference, schema_version: true },
    { ...reference, schema_version: 2 }, { ...reference, status: 'valued' },
    { ...reference, included_in_supported_total: true },
    { ...reference, included_in_supported_total: undefined },
    { ...reference, basis: '' }, { ...reference, basis: {} },
    { ...reference, comparables: {} }, { ...reference, comparables: [] },
  ])('withholds malformed or valuation-like envelopes %j', payload => {
    expect(readMedalPriceReference({ medal_price_reference_v1: payload })).toBeNull();
  });
  it('reads the original single-lot GBP reference without creating a specimen valuation', () => {
    expect(readMedalPriceReference({ medal_price_reference_v1: reference })).toEqual(reference);
  });
});
