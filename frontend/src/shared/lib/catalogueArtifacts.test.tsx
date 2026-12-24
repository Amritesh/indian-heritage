import { readFileSync } from 'node:fs';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readCatalogueEnrichment } from './catalogueEnrichment';
import { filterPhilatelicCatalogue } from './philatelicFilters';
import { CatalogueResearch } from '@/features/item-details/components/CatalogueResearch';

// Vitest runs from frontend; use the retained local contract artifacts verbatim.
const artifactRoot = '../.heritage/stamp-catalogue-enrichment-v1/';
const metadata = JSON.parse(readFileSync(`${artifactRoot}metadata-items.json`, 'utf8'));
const prices = JSON.parse(readFileSync(`${artifactRoot}pricing-v1/pricing-valuations.json`, 'utf8')).records;
type ArtifactRow = { id: string; attributes: { catalogue_enrichment_v1: { fields: { denomination: { literal: string } }; valuation: { status: string; estimate_inr: number } } } };
const ask = (prices as ArtifactRow[]).find(row => row.attributes.catalogue_enrichment_v1.valuation.status === 'conditional_asking_benchmark')!;
const matched = (metadata as ArtifactRow[]).find(row => row.id === ask.id)!;
const attributes = { catalogue_enrichment_v1: { ...matched.attributes.catalogue_enrichment_v1, ...ask.attributes.catalogue_enrichment_v1 } };
afterEach(cleanup);
describe('real enrichment and pricing contract', () => {
  it('displays structured denomination and preserves supported type-date provenance', () => {
    const result = readCatalogueEnrichment(attributes)!;
    expect(result.fields.denomination).toBe(matched.attributes.catalogue_enrichment_v1.fields.denomination.literal);
    expect(result.evidence.issue_date.provenance).toBe('reference');
    expect(filterPhilatelicCatalogue([{ id: matched.id, attributes }], { issueYear: Number(result.fields.issue_date!.slice(0, 4)) })).toHaveLength(1);
  });
  it('shows the actual single dealer ask and comparability gaps without a fabricated range or supported estimate', () => {
    render(<CatalogueResearch enrichment={readCatalogueEnrichment(attributes)!} />);
    expect(screen.getByText(`₹${ask.attributes.catalogue_enrichment_v1.valuation.estimate_inr.toLocaleString('en-IN')}`)).toBeTruthy();
    expect(screen.getByText(/Comparability gaps: denomination, condition/)).toBeTruthy();
    expect(screen.getByText(/Excluded from supported valuation totals/)).toBeTruthy();
    expect(screen.getByText(/Supported specimen estimate: Not established/)).toBeTruthy();
    expect(filterPhilatelicCatalogue([{ id: matched.id, attributes }], { priceStatus: 'asking' })).toHaveLength(1);
    expect(filterPhilatelicCatalogue([{ id: matched.id, attributes }], { priceStatus: 'supported' })).toHaveLength(0);
  });
});
