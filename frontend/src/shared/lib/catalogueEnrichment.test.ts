import { describe, expect, it } from 'vitest';
import { readCatalogueEnrichment } from './catalogueEnrichment';

describe('catalogue enrichment boundary', () => {
  it('reads v2 research separately without overwriting legacy fields or certifying identity or price', () => {
    const attributes = {
      catalogue_enrichment_v1: { schema_version: 1, fields: { issuer: 'Retained issuer' } },
      curation_verifier_v2: {
        engine_version: '2', input_sha256: 'source-hash', checked_at: '2026-10-25',
        fields: { issuer: { value: 'Candidate issuer', status: 'research_candidate', reason: 'Match pending', citations: [{ url: 'https://example.com/reference', title: 'Reference', quote: 'Candidate issue' }] } },
        findings: ['condition_unknown'], research_status: 'research_candidate', identity_certified: true, valuation_supported: true,
      },
    };
    const before = JSON.stringify(attributes);
    const result = readCatalogueEnrichment(attributes)!;
    expect(result.fields.issuer).toBe('Retained issuer');
    expect(result.curation?.fields).toEqual([{ field: 'issuer', value: 'Candidate issuer', status: 'research_candidate', reason: 'Match pending', citations: [{ url: 'https://example.com/reference', title: 'Reference', kind: 'uncertain', quote: 'Candidate issue', gaps: [] }] }]);
    expect(result.curation?.identityCertified).toBe(false);
    expect(result.curation?.valuationSupported).toBe(false);
    expect(result.valuation.supported).toBe(false);
    expect(JSON.stringify(attributes)).toBe(before);
  });
  it('opens v2-only evidence without inserting candidates into established metadata or prices', () => {
    const result = readCatalogueEnrichment({ curation_verifier_v2: {
      engine_version: '2', fields: { denomination: { value: { literal: 'One rupee', unit: 'INR' }, status: 'research_candidate' }, price: { value: 10000, status: 'research_candidate' } },
    } });
    expect(result).not.toBeNull();
    expect(result?.fields).toEqual({});
    expect(result?.valuation.range).toBeNull();
    expect(result?.valuation.askingAmount).toBeNull();
    expect(result?.curation?.fields[0].value).toBe('One rupee');
  });
  it('rejects missing or unsupported versions without inventing fields', () => {
    expect(readCatalogueEnrichment({})).toBeNull();
    expect(readCatalogueEnrichment({ catalogue_enrichment_v1: { schema_version: 2 } })).toBeNull();
  });
  it('keeps provenance and asking evidence without promoting it to a supported value', () => {
    const result = readCatalogueEnrichment({ catalogue_enrichment_v1: {
      schema_version: 1, title: 'Candidate issue', fields: { issue_date: '1947-08-15', condition: 'Used' },
      field_evidence: { issue_date: { provenance: 'reference', reason: 'Reference issue date; match pending' } },
      identification: { status: 'tentative', reasons: ['Perforation needs inspection'] },
      valuation: { status: 'conditional_asking', low_inr: 100, high_inr: 200, included_in_supported_total: true },
      sources: [{ url: 'javascript:alert(1)', title: 'Unsafe' }, { url: 'https://example.com/issue', title: 'Issue', evidence_kind: 'reference' }],
    } });
    expect(result?.fields.issue_date).toBe('1947-08-15');
    expect(result?.evidence.issue_date).toEqual({ provenance: 'reference', reason: 'Reference issue date; match pending' });
    expect(result?.evidence.condition.provenance).toBe('uncertain');
    expect(result?.valuation.supported).toBe(false);
    expect(result?.valuation.range).toEqual([100, 200]);
    expect(result?.sources).toHaveLength(1);
  });
  it('retains medal album excerpts and evidence kinds without inventing historical verification', () => {
    const result = readCatalogueEnrichment({ catalogue_enrichment_v1: {
      schema_version: 1, sources: [
        { url: 'https://example.com/album.pdf#page=6', source_id: 'album-p006-c01', excerpt: 'GEORGE V - 1919', evidence_type: 'supplied_album_visual_observation' },
        { url: 'javascript:alert(1)', excerpt: 'Unsafe' },
        { url: 'https://example.com/other', quoted_text: { invented: true }, excerpt: { invented: true } },
      ],
    } });
    expect(result?.sources[0]).toEqual({ url: 'https://example.com/album.pdf#page=6', title: 'album-p006-c01', kind: 'supplied_album_visual_observation', quote: 'GEORGE V - 1919', gaps: [] });
    expect(result?.sources).toHaveLength(2);
    expect(result?.sources[1].quote).toBe('');
    expect(result?.sourceSupportedIssueDate).toBe(false);
    expect(result?.valuation.supported).toBe(false);
  });
  it('does not render malformed or reversed ranges or stringify objects', () => {
    const result = readCatalogueEnrichment({ catalogue_enrichment_v1: {
      schema_version: 1, fields: { denomination: { value: 'untrusted shape' } },
      valuation: { low_inr: 500, high_inr: 100 },
    } });
    expect(result?.fields.denomination).toBeUndefined();
    expect(result?.valuation.range).toBeNull();
  });
});
