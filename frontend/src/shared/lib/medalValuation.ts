import { asRecord } from './catalogueEnrichment';

export interface MedalSaleComparable {
  url: string;
  title: string;
  amount: number;
  currency: 'GBP';
  evidence_kind: 'realised_single_lot' | 'dealer_asking_single';
  quoted_text: string;
  lot_description: string;
  sale_date?: string;
  observed_at?: string;
}

export interface MedalPriceReference {
  schema_version: 1;
  status: 'reference_only';
  comparables: MedalSaleComparable[];
  basis: string;
  included_in_supported_total: false;
  low_gbp?: number;
  high_gbp?: number;
}

function publicHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password
      && (!url.port || url.port === '443')
      && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host)
      && !/(?:^|\.)(?:localhost|local|internal|test|invalid|onion|home|lan)$/.test(host);
  } catch {
    return false;
  }
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function validTimestamp(value: unknown): value is string {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)
    && validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

function readComparable(value: unknown): MedalSaleComparable | null {
  const raw = asRecord(value);
  if (!publicHttpsUrl(raw.url) || typeof raw.amount !== 'number'
    || !Number.isFinite(raw.amount) || raw.amount <= 0
    || raw.currency !== 'GBP' || (raw.evidence_kind !== 'realised_single_lot' && raw.evidence_kind !== 'dealer_asking_single')
    || typeof raw.title !== 'string' || !raw.title.trim()
    || typeof raw.quoted_text !== 'string' || !raw.quoted_text.trim()
    || typeof raw.lot_description !== 'string' || !raw.lot_description.trim()) return null;
  if ((raw.evidence_kind === 'realised_single_lot' || raw.sale_date !== undefined) && !validDate(raw.sale_date)) return null;
  if ((raw.evidence_kind === 'dealer_asking_single' || raw.observed_at !== undefined) && !validTimestamp(raw.observed_at)) return null;
  return {
    url: raw.url, title: raw.title, amount: raw.amount, currency: 'GBP',
    evidence_kind: raw.evidence_kind as MedalSaleComparable['evidence_kind'], quoted_text: raw.quoted_text,
    lot_description: raw.lot_description,
    ...(typeof raw.sale_date === 'string' ? { sale_date: raw.sale_date } : {}),
    ...(typeof raw.observed_at === 'string' ? { observed_at: raw.observed_at } : {}),
  };
}

// Deliberately separate from specimen price readers: no conversion, estimate or total.
export function readMedalPriceReference(attributes?: Record<string, unknown> | null): MedalPriceReference | null {
  const raw = asRecord(attributes?.medal_price_reference_v1);
  if (raw.schema_version !== 1 || raw.status !== 'reference_only'
    || raw.included_in_supported_total !== false
    || typeof raw.basis !== 'string' || !raw.basis.trim()
    || !Array.isArray(raw.comparables) || !raw.comparables.length) return null;
  const comparables: MedalSaleComparable[] = [];
  for (const value of raw.comparables) {
    const comparable = readComparable(value);
    if (!comparable) return null;
    comparables.push(comparable);
  }
  const hasRange = raw.low_gbp !== undefined || raw.high_gbp !== undefined;
  const amounts = comparables.map(source => source.amount);
  if (hasRange && (typeof raw.low_gbp !== 'number' || typeof raw.high_gbp !== 'number'
    || !Number.isFinite(raw.low_gbp) || !Number.isFinite(raw.high_gbp)
    || raw.low_gbp <= 0 || raw.low_gbp > raw.high_gbp
    || raw.low_gbp !== Math.min(...amounts) || raw.high_gbp !== Math.max(...amounts))) return null;
  return {
    schema_version: 1, status: 'reference_only', comparables,
    basis: raw.basis, included_in_supported_total: false,
    ...(hasRange
      ? { low_gbp: raw.low_gbp as number, high_gbp: raw.high_gbp as number } : {}),
  };
}
