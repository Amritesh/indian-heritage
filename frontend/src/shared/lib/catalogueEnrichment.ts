export const catalogueFieldLabels = {
  country: 'Country', issuer: 'Issuer', period: 'Period', issue_date: 'Issue date',
  denomination: 'Denomination', issue_type: 'Issue type', theme: 'Theme / design',
  format: 'Format', catalogue_number: 'Catalogue number', condition: 'Condition',
} as const;
type Field = keyof typeof catalogueFieldLabels;
export const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const strings = (value: unknown): string[] => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
export type CatalogueSource = { url: string; title: string; kind: string; quote: string; gaps: string[] };
function sources(value: unknown): CatalogueSource[] {
  return (Array.isArray(value) ? value : []).flatMap(raw => {
    const source = asRecord(raw);
    const url = text(source.url);
    try { if (!['https:', 'http:'].includes(new URL(url).protocol)) return []; } catch { return []; }
    return [{ url, title: text(source.title) || text(source.source_id) || url, kind: text(source.evidence_kind) || text(source.evidence_type) || 'uncertain', quote: text(source.quoted_text) || text(source.excerpt), gaps: strings(source.comparability_gaps) }];
  });
}
/** Versioned public display boundary. Never promotes research asks into supported totals. */
export function readCatalogueEnrichment(attributes: Record<string, unknown> | undefined | null) {
  const legacy = asRecord(attributes?.catalogue_enrichment_v1);
  const raw = legacy.schema_version === 1 ? legacy : {};
  const verifier = asRecord(attributes?.curation_verifier_v2);
  const curation = Object.keys(verifier).length ? {
    engineVersion: text(verifier.engine_version), inputSha256: text(verifier.input_sha256), checkedAt: text(verifier.checked_at),
    researchStatus: text(verifier.research_status) || 'unknown',
    identityCertified: false as const, valuationSupported: false as const,
    findings: strings(verifier.findings),
    fields: Object.entries(asRecord(verifier.fields)).map(([field, rawEntry]) => {
      const entry = asRecord(rawEntry);
      const status = text(entry.status);
      return {
        field, value: text(entry.value) || text(asRecord(entry.value).literal),
        status: ['research_candidate', 'unknown', 'conflict', 'unsupported', 'supported'].includes(status) ? status : 'unknown',
        reason: text(entry.reason),
        citations: sources((Array.isArray(entry.citations) ? entry.citations : []).map(citation => {
          const source = asRecord(citation);
          return { ...source, quoted_text: source.quote };
        })),
      };
    }),
  } : null;
  if (legacy.schema_version !== 1 && !curation) return null;
  const rawFields = asRecord(raw.fields);
  const rawEvidence = asRecord(raw.field_evidence);
  const fields: Partial<Record<Field, string>> = {};
  const evidence = {} as Record<Field, { provenance: 'observed' | 'reference' | 'uncertain'; reason: string }>;
  for (const key of Object.keys(catalogueFieldLabels) as Field[]) {
    // The contract denomination is a literal transcription, not a scalar value.
    const value = key === 'denomination' && typeof rawFields[key] === 'object'
      ? text(asRecord(rawFields[key]).literal) : text(rawFields[key]);
    if (value) fields[key] = value;
    const entry = asRecord(rawEvidence[key]);
    const kind = text(entry.provenance ?? entry.evidence_kind ?? entry.status ?? rawEvidence[key]);
    const reference = ['matched_reference_authority', 'matched_reference_issue_type', 'derived_from_matched_issue_date', 'azure_identity_plus_explicit_reference_date'].includes(kind);
    const observed = ['observed_transcription', 'retained_visual_observation', 'azure_visual_observation_not_certification'].includes(kind);
    evidence[key] = { provenance: reference ? 'reference' : observed ? 'observed' : kind === 'observed' || kind === 'reference' ? kind : 'uncertain',
      reason: text(entry.reason ?? entry.basis ?? entry.quoted_text) || strings(entry.reasons).join('; ') };
  }
  const identification = asRecord(raw.identification);
  const valuation = asRecord(raw.valuation);
  const low = valuation.low_inr, high = valuation.high_inr;
  const range: [number, number] | null = typeof low === 'number' && typeof high === 'number'
    && Number.isFinite(low) && Number.isFinite(high) && low > 0 && high >= low ? [low, high] : null;
  const askingAmount = text(valuation.status).includes('asking') && typeof valuation.estimate_inr === 'number'
    && Number.isFinite(valuation.estimate_inr) && valuation.estimate_inr > 0 ? valuation.estimate_inr : null;
  return {
    title: text(raw.title), description: text(raw.description), fields, evidence, curation,
    // Generic reference/candidate dates are not matched type-date evidence.
    sourceSupportedIssueDate: asRecord(rawEvidence.issue_date).status === 'azure_identity_plus_explicit_reference_date',
    identification: { status: text(identification.status) || 'Unconfirmed', confidence: text(identification.confidence), reasons: strings(identification.reasons) },
    sources: sources(raw.sources),
    valuation: { status: text(valuation.status) || 'unpriced', range, askingAmount, supported: false as const,
      basis: text(valuation.basis), unpricedReason: text(valuation.unpriced_reason), sources: sources(valuation.sources) },
  };
}
