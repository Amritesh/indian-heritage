import { extractPhilatelicPrice } from './philatelicPrice';
import { readCatalogueEnrichment } from './catalogueEnrichment';

/** Structural subset shared by pipeline drafts and offline staging items. */
export type PhilatelicCatalogueRecord = {
  id: string;
  canonical_id?: string;
  title?: string;
  attributes?: Record<string, unknown> | null;
};

export type PhilatelicCatalogueProfile = {
  item_id: string;
  attributes?: Record<string, unknown> | null;
};

export type PhilatelicCatalogueFilters = {
  search?: string;
  album?: string;
  issueYear?: number;
  /** Opt-in observations/reference dates are search hints, never issue confirmation. */
  includeCandidateDates?: boolean;
  denomination?: string;
  condition?: string;
  type?: string;
  theme?: string;
  priceStatus?: 'supported' | 'asking' | 'unpriced' | 'unsupported';
};

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim().toLowerCase() : '';
const matches = (value: unknown, filter: string | undefined): boolean =>
  !filter?.trim() || text(value) === text(filter);
const year = (value: unknown): number | null => {
  if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}-\d{2})?$/.test(value)) return null;
  const result = Number(value.slice(0, 4));
  return result > 0 ? result : null;
};
const searchable = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(searchable).join(' ');
  return text(value);
};

/**
 * Apply before normalizeArchiveItem: that mapper drops stamp attributes and only
 * reads numismatic scalar prices. Pass package.items and its optional
 * philatelic_item_profiles (joined by item_id). No network or mutation.
 * Condition/type/theme remain observations, not accepted specimen facts.
 */
export function filterPhilatelicCatalogue<T extends PhilatelicCatalogueRecord>(
  records: readonly T[], filters: PhilatelicCatalogueFilters = {},
  profiles: readonly PhilatelicCatalogueProfile[] = [],
): T[] {
  const profileById = new Map(profiles.map(profile => [profile.item_id, profile]));
  const query = text(filters.search);
  return records.filter(record => {
    const attributes = object(record.attributes);
    const enrichment = readCatalogueEnrichment(attributes);
    const candidate = object(attributes.candidate_metadata);
    const profile = object(profileById.get(record.id)?.attributes);
    const aliases: Record<string, keyof NonNullable<typeof enrichment>['fields']> = { type: 'issue_type', catalogue_id: 'catalogue_number', condition_observation: 'condition' };
    const field = (key: string): unknown => enrichment?.fields[(aliases[key] || key) as keyof typeof enrichment.fields] ?? attributes[key] ?? candidate[key];
    const condition = enrichment?.fields.condition ?? profile.observed_condition ?? field('condition_observation');
    const fields = [
      enrichment?.title, enrichment?.description, ...Object.values(enrichment?.fields || {}),
      record.id, record.canonical_id, record.title, attributes.source_location_id,
      field('album_id'), field('catalogue_id'), field('denomination'),
      field('theme'), field('type'), condition, attributes.publicTags,
      field('issue_date'), field('issue_date_candidate'),
    ];
    if (query && !fields.map(searchable).join(' ').includes(query)) return false;
    if (!matches(field('album_id'), filters.album)
      || !matches(field('denomination'), filters.denomination)
      || !matches(condition, filters.condition)
      || !matches(field('type'), filters.type)
      || !matches(field('theme'), filters.theme)) return false;
    if (filters.issueYear !== undefined) {
      // candidate_metadata.issue_date is itself candidate-only, not confirmed.
      const supportedTypeDate = enrichment?.sourceSupportedIssueDate ? enrichment.fields.issue_date : undefined;
      const confirmed = year(attributes.issue_date ?? supportedTypeDate);
      let dates: unknown[] = [attributes.issue_date ?? supportedTypeDate];
      if (confirmed === null && filters.includeCandidateDates) {
        const references = field('release_date_candidates');
        dates = [enrichment?.fields.issue_date, candidate.issue_date, field('issue_date_candidate'),
          ...(Array.isArray(references) ? references.map(value => object(value).date) : [])];
      }
      if (!Number.isInteger(filters.issueYear) || filters.issueYear <= 0
        || !dates.some(date => year(date) === filters.issueYear)) return false;
    }
    if (filters.priceStatus) {
      // Profile attributes are authoritative when present; never mine candidate
      // valuations or conditional_evidence for a price.
      const priceAttributes = profileById.has(record.id) ? profile : attributes;
      const price = extractPhilatelicPrice(priceAttributes);
      const valuation = object(priceAttributes.valuation);
      const hasPrice = [price.min, price.max, price.avg].some(value => value !== null);
      const asking = !price.supported && hasPrice && (
        valuation.price_type === 'asking' || priceAttributes.price_type === 'asking'
        || (valuation.currency === 'INR' && Array.isArray(valuation.range_inr))
      );
      const enrichmentAsking = enrichment && (enrichment.valuation.range !== null || enrichment.valuation.askingAmount !== null) && enrichment.valuation.status.includes('asking');
      const status = enrichment ? enrichmentAsking ? 'asking' : enrichment.valuation.range && enrichment.valuation.status !== 'unpriced' ? 'unsupported' : 'unpriced'
        : price.supported ? 'supported' : asking ? 'asking' : hasPrice ? 'unsupported' : 'unpriced';
      if (filters.priceStatus !== status) return false;
    }
    return true;
  });
}
