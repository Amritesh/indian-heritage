import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MedalCatalogueResearch } from './MedalCatalogueResearch';

const catalogue = {
  schema_version: 1,
  category: 'Commemorative medal', year: '1911', issuer: 'Municipal Board',
  sources: [{ source_id: 'page6', url: 'https://example.com/album.pdf#page=6', page_number: 6, excerpt: 'JUBILEE 1911' }],
  claims: ['category', 'year', 'issuer'].map(field => ({ field, value: ({ category: 'Commemorative medal', year: '1911', issuer: 'Municipal Board' } as Record<string, string>)[field], claim_type: 'source_reported', source_ids: ['page6'] })),
  critic: { caption_binding: 'supported' }, uncertainties: ['Reverse not shown'],
  research_status: 'source_observed_external_match_held',
};
const priceReference = {
  schema_version: 1, status: 'reference_only', included_in_supported_total: false,
  basis: 'Comparable type only; no specimen match established.',
  comparables: [{
    url: 'https://example.com/auction/lot-42', title: 'Auction lot 42', amount: 1250.5,
    currency: 'GBP', evidence_kind: 'realised_single_lot', quoted_text: 'Sold for £1,250.50',
    lot_description: 'A commemorative medal in the reference sale', sale_date: '2024-05-15',
  }, {
    url: 'https://example.com/auction/lot-43', title: 'Auction lot 43', amount: 500,
    currency: 'GBP', evidence_kind: 'realised_single_lot', quoted_text: 'Sold for £500',
    lot_description: 'Another reference medal', sale_date: '2024-06-01',
  }],
};

describe('MedalCatalogueResearch', () => {
  it('labels mixed dealer asking and realised references with an original GBP range, not a specimen valuation', () => {
    const asking = {
      url: 'https://example.com/dealer/medal', title: 'Dealer medal listing', amount: 300,
      currency: 'GBP', evidence_kind: 'dealer_asking_single', quoted_text: 'Price £300',
      lot_description: 'Single medal offered by dealer', observed_at: '2026-11-07T12:30:00Z',
    };
    render(<MedalCatalogueResearch attributes={{ medal_price_reference_v1: {
      ...priceReference, comparables: [asking, priceReference.comparables[0]], low_gbp: 300, high_gbp: 1250.5,
    } }} />);
    expect(screen.getByText('Indicative reference range: GBP 300.00–1,250.50')).toBeTruthy();
    expect(screen.getByText('Dealer asking price · not a realised sale')).toBeTruthy();
    expect(screen.getByText('Realised auction price · single lot')).toBeTruthy();
    expect(screen.getByText('Observed at: 2026-11-07T12:30:00Z')).toBeTruthy();
    expect(screen.getByText('Sale date: 2024-05-15')).toBeTruthy();
    expect(screen.getByRole('link', { name: asking.title }).getAttribute('href')).toBe(asking.url);
    expect(screen.getByText(asking.quoted_text)).toBeTruthy();
    expect(screen.getByText(/Reference only — not a valuation of this medal/)).toBeTruthy();
    expect(screen.queryByText(/INR|1,550/)).toBeNull();
  });
  it.each([{ low_gbp: 400, high_gbp: 1250.5 }, { low_gbp: 500 }])('withholds invalid range evidence %j', range => {
    render(<MedalCatalogueResearch attributes={{ medal_price_reference_v1: { ...priceReference, ...range } }} />);
    expect(screen.queryByRole('link', { name: 'Auction lot 42' })).toBeNull();
    expect(screen.queryByText(/Indicative reference range/)).toBeNull();
  });
  it.each([
    undefined, null, {},
    { ...priceReference, schema_version: '1' },
    { ...priceReference, schema_version: 2 },
    { ...priceReference, status: 'valued' },
    { ...priceReference, included_in_supported_total: true },
    ...[
      { url: 'javascript:alert(1)' }, { url: 'https://127.0.0.1/lot' },
      { quoted_text: '' }, { amount: 0 }, { amount: true }, { amount: Infinity },
      { currency: 'USD' }, { evidence_kind: 'asking_price' },
    ].map(overrides => ({ ...priceReference, comparables: [{ ...priceReference.comparables[0], ...overrides }] })),
  ])('does not render unsupported price evidence %j', payload => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: catalogue, medal_price_reference_v1: payload }} />);
    expect(screen.queryByRole('heading', { name: 'Comparable sale prices' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Auction lot 42' })).toBeNull();
    expect(screen.queryByText('GBP 1,250.50')).toBeNull();
    expect(screen.getByText('Reverse not shown')).toBeTruthy();
    expect(screen.getByText(/Specimen valuation: No supported estimate presented/)).toBeTruthy();
  });
  it('never renders a generic coin price as a medal comparable', () => {
    render(<MedalCatalogueResearch attributes={{ price: 9999, coin_price_reference_v1: priceReference }} />);
    expect(screen.queryByRole('heading', { name: 'Comparable sale prices' })).toBeNull();
    expect(screen.queryByText(/GBP|9,999/)).toBeNull();
  });
  it('keeps unconfirmed identity unconfirmed even when sale references are present', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue, critic: { caption_binding: 'uncertain' } }, medal_price_reference_v1: priceReference }} />);
    expect(screen.getByRole('heading', { name: 'Comparable sale prices' })).toBeTruthy();
    expect(screen.getAllByText('Unconfirmed caption association · not authenticated')).toHaveLength(3);
    expect(screen.getByText(/Caption association unconfirmed/)).toBeTruthy();
    expect(screen.queryByText('Source-reported · not authenticated')).toBeNull();
  });
  it('displays comparable GBP sale prices with quoted evidence while preserving specimen holds', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: catalogue, medal_price_reference_v1: priceReference, price: 9999 }} />);
    expect(screen.getByRole('heading', { name: 'Comparable sale prices' })).toBeTruthy();
    expect(screen.getByText('GBP 1,250.50')).toBeTruthy();
    expect(screen.getByText('GBP 500.00')).toBeTruthy();
    for (const source of priceReference.comparables) {
      const link = screen.getByRole('link', { name: source.title });
      expect(link.getAttribute('href')).toBe(source.url);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noreferrer noopener');
      expect(screen.getByText(source.quoted_text)).toBeTruthy();
      expect(screen.getByText(source.lot_description)).toBeTruthy();
      expect(screen.getByText(`Sale date: ${source.sale_date}`)).toBeTruthy();
    }
    expect(screen.getByText(priceReference.basis)).toBeTruthy();
    expect(screen.getByText('Reference only — not a valuation of this medal. Recipient, condition and authenticity are unverified; excluded from album total.')).toBeTruthy();
    expect(screen.getByText(/Specimen valuation: No supported estimate presented/)).toBeTruthy();
    expect(screen.getByText('Reverse not shown')).toBeTruthy();
    expect(screen.getByText(/External reference matching: Not completed/)).toBeTruthy();
    expect(screen.queryByText(/9,999|1,750|INR/)).toBeNull();
  });
  it('shows supported source reports, exact captions, provenance, gaps and retained uncertainty without stamp fields', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: catalogue }} />);
    expect(screen.getByText('Municipal Board')).toBeTruthy();
    expect(screen.getAllByText('Source-reported · not authenticated')).toHaveLength(3);
    expect(screen.getByText('JUBILEE 1911')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Album source · page 6' }).getAttribute('href')).toBe(catalogue.sources[0].url);
    expect(screen.getByText('Reverse not shown')).toBeTruthy();
    expect(screen.getByText(/External reference matching: Not completed/)).toBeTruthy();
    expect(screen.getByText(/Weight, metal, grade and authenticity/)).toBeTruthy();
    expect(screen.queryByText('Denomination')).toBeNull();
    expect(screen.queryByText('Not established')).toBeNull();
  });
  it('labels uncertain source associations, never supported specimen identification', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue, critic: { caption_binding: 'uncertain' } } }} />);
    expect(screen.getAllByText('Unconfirmed caption association · not authenticated')).toHaveLength(3);
    expect(screen.getByText(/Caption association unconfirmed/)).toBeTruthy();
    expect(screen.queryByText('Source-reported · not authenticated')).toBeNull();
  });
  it('does not certify raw values with missing claims, malformed sources or bad links', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue, claims: [], sources: [{ source_id: 'page6', url: 'javascript:alert(1)', excerpt: '' }], uncertainties: [{ arbitrary: 'not rendered' }] } }} />);
    expect(screen.queryByText('Municipal Board')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText(/No caption excerpt retained/)).toBeTruthy();
    expect(screen.getByText(/No evidence-bound catalogue fields/)).toBeTruthy();
    expect(screen.queryByText('[object Object]')).toBeNull();
  });
  it('does not consume captions or research metadata from unsupported schema versions', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue, schema_version: 2 } }} />);
    expect(screen.queryByText('Municipal Board')).toBeNull();
    expect(screen.queryByText('JUBILEE 1911')).toBeNull();
    expect(screen.queryByText('Reverse not shown')).toBeNull();
    expect(screen.queryByText(/External reference matching: Not completed/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('cannot display field claims when their source link is unsafe', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue,
      sources: [{ ...catalogue.sources[0], url: 'javascript:alert(1)' }],
    } }} />);
    expect(screen.queryByText('Municipal Board')).toBeNull();
    expect(screen.queryByText('Source-reported · not authenticated')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('withholds critic-rejected fields while retaining labelled source text', () => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: { ...catalogue,
      critic: { caption_binding: 'uncertain', unsupported_fields: ['issuer'] },
    } }} />);
    expect(screen.queryByText('Municipal Board')).toBeNull();
    expect(screen.getAllByText('Unconfirmed caption association · not authenticated')).toHaveLength(2);
    expect(screen.getByText('JUBILEE 1911')).toBeTruthy();
    expect(screen.getByText(/Nearby source text is not a confirmed specimen attribution/)).toBeTruthy();
    expect(screen.queryByText('Source-reported · not authenticated')).toBeNull();
  });
  it.each([undefined, null, [], 'broken', { year: { arbitrary: 'unsafe' }, claims: 'broken', sources: 'broken' }])('handles malformed payload %j', payload => {
    render(<MedalCatalogueResearch attributes={{ medal_catalogue_v1: payload }} />);
    expect(screen.getByText(/No evidence-bound catalogue fields/)).toBeTruthy();
  });
});
