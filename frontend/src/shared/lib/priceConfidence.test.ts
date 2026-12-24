import { describe, expect, it } from 'vitest';
import { priceNeedsConfirmation, priceStatusLabel } from './priceConfidence';

describe('banknote price confidence', () => {
  it('leaves legacy values and supported estimates unchanged', () => {
    expect(priceNeedsConfirmation(undefined)).toBe(false);
    expect(priceNeedsConfirmation('supported_estimate')).toBe(false);
  });
  it('marks weak, nominal, and unpriced values for prominent review', () => {
    for (const status of ['guide_reference', 'family_reference', 'series_reference', 'denomination_reference', 'lot_share', 'indicative', 'face_value', 'price_queued', 'no_market_evidence']) {
      expect(priceNeedsConfirmation(status)).toBe(true);
      expect(priceStatusLabel(status)).toBeTruthy();
    }
    expect(priceStatusLabel('face_value')).toContain('not a collector-market estimate');
  });
});
