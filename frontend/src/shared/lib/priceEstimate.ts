export type PublicPriceRow = {
  estimated_public_price_min?: number | string | null;
  estimated_public_price_max?: number | string | null;
  attributes?: Record<string, unknown> | null;
} | null | undefined;

/**
 * Public price estimate for one item, in INR.
 * Prefers an explicit researched average (attributes.estimated_public_price_avg, written by the
 * banknote onboarding for album 24) because a comparable-sales median is not the min/max midpoint.
 * Older rows (coins) have no stored average and keep the previous midpoint behaviour.
 */
export function publicPriceAverage(row: PublicPriceRow): number {
  if (!row) return 0;
  const stored = Number(row.attributes?.estimated_public_price_avg ?? NaN);
  if (Number.isFinite(stored) && stored > 0) return stored;
  const min = row.estimated_public_price_min == null ? null : Number(row.estimated_public_price_min);
  const max = row.estimated_public_price_max == null ? null : Number(row.estimated_public_price_max);
  if (min != null && max != null) return (min + max) / 2;
  return min ?? max ?? 0;
}
