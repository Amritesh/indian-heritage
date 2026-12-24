import { asRecord } from './catalogueEnrichment';
export type MedalCategory = 'medal' | 'token' | 'memorial';
export function isMedalsDomain(collection: { domainId?: string; domainSlug?: string } | undefined | null) {
  return collection?.domainId === '784c3978-7768-4556-bb34-00d259e7937b' || collection?.domainSlug === 'medals-tokens';
}
/** Literal catalogue observations only; never reads valuation into a display price. */
function observedText(value: unknown, depth = 0): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (depth > 4) return '';
  if (Array.isArray(value)) return value.map(entry => observedText(entry, depth + 1)).filter(Boolean).join('; ');
  const record = asRecord(value);
  for (const key of ['literal', 'value', 'observed', 'text']) {
    if (key in record) return observedText(record[key], depth + 1);
  }
  // Side-specific inscriptions are transcriptions, not research metadata.
  return ['obverse', 'reverse', 'edge'].map(key => observedText(record[key], depth + 1)).filter(Boolean).join('; ');
}
export function readMedalCatalogue(attributes: Record<string, unknown> | undefined | null) {
  const raw = asRecord(attributes?.medal_catalogue_v1);
  if (!Object.keys(raw).length) return null;
  return { category: observedText(raw.category), issuer: observedText(raw.issuer), event: observedText(raw.event), year: observedText(raw.year), ribbon: observedText(raw.ribbon), inscriptions: observedText(raw.inscriptions) };
}
export const medalDetailFields = ['category', 'year', 'event', 'issuer', 'ribbon', 'inscriptions'] as const;
const medalLabels = { category: 'Classification', year: 'Year', event: 'Event', issuer: 'Issuer', ribbon: 'Ribbon', inscriptions: 'Inscriptions' };
function sourceUrl(value: unknown, page: unknown): string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value) || typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) return '';
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname && !url.username && !url.password && url.hash === `#page=${page}` ? value : '';
  } catch {
    return '';
  }
}
/** Compare retained values before formatting; side labels and types are evidence. */
function sameRetainedValue(left: unknown, right: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((entry, index) => sameRetainedValue(entry, right[index], depth + 1));
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const a = asRecord(left), b = asRecord(right);
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && sameRetainedValue(a[key], b[key], depth + 1));
}
/** Detail values require an exact retained claim and resolvable source IDs.
 * Caption binding is visual association only, never historical certification. */
export function readMedalResearch(attributes: Record<string, unknown> | undefined | null) {
  const payload = asRecord(attributes?.medal_catalogue_v1);
  const raw = payload.schema_version === 1 ? payload : {};
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).map(asRecord).filter(source => typeof source.source_id === 'string' && source.source_id.trim()).map(source => ({
    id: source.source_id as string,
    url: sourceUrl(source.url, source.page_number),
    page: typeof source.page_number === 'number' && Number.isInteger(source.page_number) && source.page_number > 0 ? source.page_number : null,
    excerpt: typeof source.excerpt === 'string' ? source.excerpt : '',
  }));
  const sourceCounts = new Map<string, number>();
  sources.forEach(source => sourceCounts.set(source.id, (sourceCounts.get(source.id) ?? 0) + 1));
  const claims = (Array.isArray(raw.claims) ? raw.claims : []).map(asRecord);
  const critic = asRecord(raw.critic);
  const binding = critic.caption_binding === 'supported';
  const validExclusions = critic.unsupported_fields === undefined || (
    Array.isArray(critic.unsupported_fields) && critic.unsupported_fields.every(field => typeof field === 'string')
  );
  const unsupported = Array.isArray(critic.unsupported_fields) ? critic.unsupported_fields : [];
  const fields = medalDetailFields.flatMap(field => {
    if (!validExclusions || critic.caption_binding === 'unsupported' || unsupported.includes(field)) return [];
    const value = observedText(raw[field]);
    if (!value) return [];
    const claim = claims.find(claim => claim.field === field && (claim.claim_type === 'source_reported' || claim.claim_type === 'visual_observation') && sameRetainedValue(claim.value, raw[field]) && Array.isArray(claim.source_ids) && claim.source_ids.length > 0 && claim.source_ids.every(id => typeof id === 'string' && sourceCounts.get(id) === 1 && sources.some(source => source.id === id && Boolean(source.url))));
    if (!claim) return [];
    return [{ field, label: medalLabels[field], value, sourceIds: claim.source_ids as string[], evidence: !binding ? 'Unconfirmed caption association · not authenticated' : claim.claim_type === 'visual_observation' ? 'Visual observation · not authenticated' : 'Source-reported · not authenticated' }];
  });
  return { fields, sources, binding };
}
/** Selector grouping only: preserve the literal classification and its evidence label.
 * Unknown/ambiguous object types remain available in the unfiltered catalogue. */
export function readMedalCategory(attributes: Record<string, unknown> | undefined | null): MedalCategory | null {
  const classification = readMedalResearch(attributes).fields.find(field => field.field === 'category')?.value
    .toLowerCase().replace(/^source-reported\s*:?\s*/, '').replace(/\s*\(source-reported\)$/, '').trim() ?? '';
  if (/^(?:miniature )?token$/.test(classification)) return 'token';
  if (/^memorial(?: plaque(?: \(medallion\))?)?$/.test(classification)) return 'memorial';
  if (/^(?:(?:temperance|miniature|coronation|civilian|victory|war) )?medal(?: for long service and good conduct)?$/.test(classification) || classification === 'military decoration') return 'medal';
  return null;
}
export function matchesMedalCategory(attributes: Record<string, unknown> | undefined | null, category?: MedalCategory) {
  return !category || readMedalCategory(attributes) === category;
}
