import { describe, expect, it } from 'vitest';
import { extractPhilatelicPrice } from './philatelicPrice';

describe('extractPhilatelicPrice', () => {
  it('returns null prices when absent without inventing an average', () => {
    expect(extractPhilatelicPrice({})).toEqual({ min: null, max: null, avg: null, status: 'unpriced', supported: false });
  });
  it('prefers explicit prices over the backend asking interval', () => {
    expect(extractPhilatelicPrice({
      estimated_public_price_min: 100, estimated_public_price_max: 200, estimated_public_price_avg: 140,
      valuation: { status: 'verified', currency: 'INR', range_inr: [10, 20] },
    })).toEqual({ min: 100, max: 200, avg: 140, status: 'verified', supported: true });
  });
  it('accepts an explicit supported valuation status', () => {
    expect(extractPhilatelicPrice({ estimated_public_price_avg: 100, valuation_status: 'supported', currency: 'INR' }).supported).toBe(true);
  });
  it('reads only the validated two-element range_inr asking schema', () => {
    expect(extractPhilatelicPrice({ valuation: { status: 'rough', currency: 'INR', range_inr: [10, 20], tentative: true, unverified: true } }))
      .toEqual({ min: 10, max: 20, avg: null, status: 'rough', supported: false });
  });
  it('never promotes a range benchmark even with a verified status', () => {
    expect(extractPhilatelicPrice({ valuation: { status: 'verified', currency: 'INR', range_inr: [10, 20] } }).supported).toBe(false);
  });
  it.each(['tentative', 'unverified', 'asking', 'rough', 'unknown'])('does not support status %s', (status) => {
    expect(extractPhilatelicPrice({ estimated_public_price_avg: 100, valuation: { status, currency: 'INR' } }).supported).toBe(false);
  });
  it.each(['tentative', 'unverified'])('honors %s flags on attributes and valuation', (flag) => {
    for (const attributes of [
      { estimated_public_price_avg: 100, [flag]: true, valuation: { status: 'verified', currency: 'INR' } },
      { estimated_public_price_avg: 100, valuation: { status: 'verified', currency: 'INR', [flag]: true } },
    ]) expect(extractPhilatelicPrice(attributes).supported).toBe(false);
  });
  it('never supports an explicit asking price', () => {
    expect(extractPhilatelicPrice({ estimated_public_price_avg: 100, valuation: { status: 'verified', currency: 'INR', price_type: 'asking' } }).supported).toBe(false);
  });
  it.each([undefined, 'USD', 'inr', true])('requires explicit INR currency (%s)', (currency) => {
    expect(extractPhilatelicPrice({ estimated_public_price_avg: 100, valuation: { status: 'verified', currency } }).supported).toBe(false);
  });
  it.each([true, false, '100', -1, 0, NaN, Infinity, {}, []])('rejects invalid explicit numeric prices (%s)', (value) => {
    const result = extractPhilatelicPrice({ estimated_public_price_min: value, estimated_public_price_avg: 100, valuation: { status: 'verified', currency: 'INR', range_inr: [10, 20] } });
    expect(result.min).toBeNull();
    expect(result.supported).toBe(false);
  });
  it.each([[20, 10], [10], [10, 20, 30], [true, 20], ['10', 20], [0, 20], { min: 10, max: 20 }].map(range => [range]))('fails closed on malformed ranges (%s)', (range) => {
    expect(extractPhilatelicPrice({ valuation: { status: 'rough', currency: 'INR', range_inr: range } }).min).toBeNull();
  });
  it('does not guess nested conditional evidence or alternate range keys', () => {
    expect(extractPhilatelicPrice({ valuation: { conditional_evidence: { range_inr: [10, 20] }, range: { min: 10, max: 20 } } }).min).toBeNull();
  });
  it('fails closed on inverted explicit bounds', () => {
    expect(extractPhilatelicPrice({ estimated_public_price_min: 200, estimated_public_price_max: 100, valuation: { status: 'verified', currency: 'INR' } }).supported).toBe(false);
  });
});
