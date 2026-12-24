import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readCatalogueEnrichment } from '@/shared/lib/catalogueEnrichment';
import { CatalogueResearch } from './CatalogueResearch';

afterEach(cleanup);

describe('curation verifier evidence display', () => {
  it('shows field-specific candidate uncertainty, conflicts and cited quotes apart from retained details', () => {
    const enrichment = readCatalogueEnrichment({
      catalogue_enrichment_v1: { schema_version: 1, fields: { issuer: 'Retained issuer' } },
      curation_verifier_v2: {
        engine_version: '2', checked_at: '2026-10-25T10:00:00Z', research_status: 'research_candidate',
        fields: {
          issuer: { value: 'Possible issuer', status: 'research_candidate', reason: 'Specimen match pending', citations: [{ url: 'https://example.com/issuer', title: 'Issuer reference', quote: 'The type lists this issuer.' }] },
          issue_date: { value: '1947', status: 'conflict', reason: 'Retained date is 1948' },
          condition: { value: null, status: 'unknown', reason: 'Physical inspection needed' },
          catalogue_number: { value: 'X1', status: 'unsupported', reason: 'No exact reference match' },
        }, findings: ['crop_identity_unresolved'], identity_certified: false, valuation_supported: false,
      },
    })!;
    render(<CatalogueResearch enrichment={enrichment} />);
    const research = screen.getByRole('region', { name: 'Curation field evidence' });
    expect(screen.getByText('Retained issuer')).toBeTruthy();
    expect(within(research).getByText('Possible issuer')).toBeTruthy();
    expect(within(research).getByText('Research candidate · unconfirmed')).toBeTruthy();
    expect(within(research).getByText('Conflict · unresolved')).toBeTruthy();
    expect(within(research).getByText('Unknown · not established')).toBeTruthy();
    expect(within(research).getByText('Unsupported · evidence missing')).toBeTruthy();
    expect(within(research).getByText('Retained date is 1948')).toBeTruthy();
    expect(within(research).getByText('Physical inspection needed')).toBeTruthy();
    expect(within(research).getByRole('link', { name: 'Issuer reference' }).getAttribute('href')).toBe('https://example.com/issuer');
    expect(within(research).getByText('The type lists this issuer.')).toBeTruthy();
    expect(within(research).getByText('crop identity unresolved')).toBeTruthy();
    expect(within(research).getByText(/Identity certification: Not established/)).toBeTruthy();
    expect(screen.getByText('Supported specimen estimate: Not established')).toBeTruthy();
  });
});
