import { describe, expect, it } from 'vitest';
import { publicPriceAverage } from './priceEstimate';

describe('publicPriceAverage', () => {
  it('keeps the midpoint for rows without a stored average (existing coins)', () => {
    expect(publicPriceAverage({ estimated_public_price_min: 100, estimated_public_price_max: 300 })).toBe(200);
  });
  it('uses the researched average when present', () => {
    expect(publicPriceAverage({ estimated_public_price_min: 120000, estimated_public_price_max: 260000,
      attributes: { estimated_public_price_avg: 180000 } })).toBe(180000);
  });
  it('treats missing prices as zero, never NaN', () => {
    expect(publicPriceAverage(null)).toBe(0);
    expect(publicPriceAverage({ estimated_public_price_min: null, estimated_public_price_max: null, attributes: {} })).toBe(0);
    expect(publicPriceAverage({ estimated_public_price_min: '50.00', estimated_public_price_max: null })).toBe(50);
  });
});
