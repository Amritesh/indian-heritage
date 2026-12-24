export type PhilatelicPrice = {
  min: number | null;
  max: number | null;
  avg: number | null;
  status: string;
  supported: boolean;
};

const positiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * Explicit public prices are not automatically verified valuations. The backend
 * pricing_research.py range_inr tuple is a dealer asking benchmark only; never
 * synthesize a valuation average or traverse conditional_evidence.
 */
export function extractPhilatelicPrice(attributes: Record<string, unknown>): PhilatelicPrice {
  const rawValuation = attributes.valuation;
  const valuation: Record<string, unknown> =
    rawValuation !== null && typeof rawValuation === 'object' && !Array.isArray(rawValuation)
      ? rawValuation as Record<string, unknown>
      : {};
  const rawStatus = valuation.status ?? attributes.valuation_status;
  const status = typeof rawStatus === 'string' ? rawStatus : 'unpriced';
  const fields = [
    attributes.estimated_public_price_min,
    attributes.estimated_public_price_max,
    attributes.estimated_public_price_avg,
  ];
  // A malformed explicit value must not silently fall back to a dealer ask.
  const hasExplicit = fields.some(value => value !== null && value !== undefined);
  let min = positiveNumber(fields[0]) ? fields[0] : null;
  let max = positiveNumber(fields[1]) ? fields[1] : null;
  const avg = positiveNumber(fields[2]) ? fields[2] : null;
  if (!hasExplicit) {
    const range = valuation.range_inr;
    if (valuation.currency === 'INR' && Array.isArray(range) && range.length === 2
      && positiveNumber(range[0]) && positiveNumber(range[1]) && range[0] <= range[1]) {
      [min, max] = range;
    }
  }
  const verifiedStatus = (value: unknown) => value === 'verified' || value === 'supported';
  const statusConflict = [valuation.status, attributes.valuation_status]
    .some(value => value != null && !verifiedStatus(value));
  const currency = valuation.currency ?? attributes.currency;
  const currencyConflict = [valuation.currency, attributes.currency]
    .some(value => value != null && value !== 'INR');
  const unsafe = [attributes, valuation].some(record =>
    ['tentative', 'unverified'].some(key => record[key] != null && record[key] !== false)
    || record.price_type === 'asking'
    || record.supported_subtotal_eligible === false);
  const validExplicit = fields.every(value => value == null || positiveNumber(value));
  const ordered = (min === null || max === null || min <= max)
    && (avg === null || ((min === null || avg >= min) && (max === null || avg <= max)));
  return {
    min, max, avg, status,
    supported: hasExplicit && validExplicit && ordered && verifiedStatus(rawStatus)
      && !statusConflict && currency === 'INR' && !currencyConflict && !unsafe,
  };
}
