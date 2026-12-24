import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ domainId: '784c3978-7768-4556-bb34-00d259e7937b', items: vi.fn(() => ({ data: { items: [], totalMatches: 0 }, refetch: vi.fn() })) }));
vi.mock('@/entities/collection/hooks/useCollections', () => ({ useCollection: () => ({ data: { id: 'test', slug: 'indian-medals-memorials-tokens-vol-iv', name: 'Vol IV', displayName: 'Vol IV', domainId: mocks.domainId, itemCount: 0, estimatedWorth: null } }) }));
vi.mock('@/entities/item/hooks/useCollectionItems', () => ({ useCollectionItems: mocks.items }));
vi.mock('@/shared/ui/ItemGrid', () => ({ ItemGrid: () => <div data-testid="item-grid" /> }));
import { CollectionDetailPage } from './CollectionDetailPage';
const reference = {
  schema_version: 1, status: 'reference_only', included_in_supported_total: false,
  basis: 'Dealer asking reference, not specimen valuation', low_gbp: 300, high_gbp: 300,
  comparables: [{ url: 'https://example.com/medal', title: 'Dealer listing', amount: 300,
    currency: 'GBP', evidence_kind: 'dealer_asking_single', quoted_text: 'Price £300',
    lot_description: 'Single medal', observed_at: '2026-11-07T12:30:00Z' }],
};
const referenceRecords = [
  { id: 'face-a', attributes: { medal_price_reference_v1: reference } },
  { id: 'face-b', attributes: { medal_price_reference_v1: reference } },
  { id: 'invalid', attributes: { medal_price_reference_v1: { ...reference, high_gbp: 400 } } },
];

const renderPage = () => render(<MemoryRouter initialEntries={['/collections/indian-medals-memorials-tokens-vol-iv']}><Routes><Route path="/collections/:slug" element={<CollectionDetailPage />} /></Routes></MemoryRouter>);
describe('medals collection UI', () => {
  it('counts loaded records with valid references without summing photographed faces into an album value', () => {
    mocks.items.mockReturnValue({ data: { items: referenceRecords as never[], totalMatches: 185 }, refetch: vi.fn() });
    renderPage();
    expect(screen.getByText('2 loaded draft records have price references')).toBeTruthy();
    expect(screen.getByText(/Reference prices are not specimen valuations and are not summed/)).toBeTruthy();
    expect(screen.getByText('Valuation pending')).toBeTruthy();
    expect(screen.queryByText('Est. Worth')).toBeNull();
    expect(screen.queryByText(/GBP|£|600/)).toBeNull();
  });
  it('does not show medal reference coverage for coin collections', () => {
    mocks.domainId = 'coins';
    try {
      mocks.items.mockReturnValue({ data: { items: referenceRecords as never[], totalMatches: 185 }, refetch: vi.fn() });
      renderPage();
      expect(screen.queryByText(/loaded draft records have price references/)).toBeNull();
    } finally { mocks.domainId = '784c3978-7768-4556-bb34-00d259e7937b'; }
  });
  it('routes UUID-domain collections to medals and retains draft uncertainty', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Medals & Tokens' }).getAttribute('href')).toBe('/domains/medals-tokens');
    expect(screen.getByText(/Geometry and authenticity are unreviewed/)).toBeTruthy();
    expect(screen.queryByText('Est. Worth')).toBeNull();
    fireEvent.change(screen.getByLabelText('Classification'), { target: { value: 'token' } });
    expect(mocks.items).toHaveBeenLastCalledWith(expect.objectContaining({ medalCategory: 'token' }));
  });
  it('shows a visible pending valuation and keeps ingestion notes in a disclosure', () => {
    renderPage();
    expect(screen.getAllByText('Valuation pending')).toHaveLength(1);
    expect(screen.getByText('Catalogue status & source coverage').tagName).toBe('SUMMARY');
    expect(screen.getByText(/Geometry and authenticity are unreviewed/).closest('details')?.open).toBe(false);
    expect(screen.getByText('Album catalogue')).toBeTruthy();
  });
  it('does not classify a coin domain by the medal album URL', () => {
    mocks.domainId = 'coins'; renderPage();
    expect(screen.queryByLabelText('Classification')).toBeNull();
    mocks.domainId = '784c3978-7768-4556-bb34-00d259e7937b';
  });
});
