import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemDetailPage } from '@/pages/item-detail/ItemDetailPage';

const mockUseAuth = vi.fn();
const mockUseItem = vi.fn();

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/entities/item/hooks/useItem', () => ({
  useItem: (...args: unknown[]) => mockUseItem(...args),
}));

vi.mock('@/features/item-details/components/RelatedItems', () => ({
  RelatedItems: () => <div>Related items</div>,
}));

const item = {
  id: 'coin-1',
  collectionId: 'mughals',
  collectionSlug: 'mughals',
  collectionName: 'Mughals',
  title: 'Gold Mohur of Akbar',
  subtitle: 'Mughal Empire',
  period: '1556-1605',
  dateText: 'ca. 1560',
  culture: 'Mughal',
  location: 'Agra',
  description: 'An imperial coin.',
  shortDescription: 'An imperial coin.',
  imageUrl: 'https://example.com/coin.jpg',
  imageAlt: 'Coin image',
  primaryMedia: null,
  gallery: [],
  materials: ['Gold'],
  tags: ['Akbar'],
  notes: [],
  pageNumber: 1,
  searchText: 'gold mohur akbar',
  searchKeywords: ['akbar'],
  denominationSystem: '',
  denominationKey: null,
  denominationRank: 0,
  denominationBaseValue: null,
  sortYearStart: 1556,
  sortYearEnd: 1605,
  estimatedPriceMin: 0,
  estimatedPriceMax: 0,
  estimatedPriceAvg: 0,
  weightGrams: null,
  sortYear: 1560,
  metadata: {},
};

describe('ItemDetailPage', () => {
  it.each(['stamp', 'coin', 'banknote'] as const)('limits draft identity disclosure to stamps (%s)', (itemType) => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, itemType }, isLoading: false, isError: false });
    render(<MemoryRouter><ItemDetailPage /></MemoryRouter>);
    const notice = screen.queryByText(/Draft record · specimen identity not certified/i);
    if (itemType === 'stamp') expect(notice).not.toBeNull();
    else expect(notice).toBeNull();
  });

  beforeEach(() => {
    mockUseAuth.mockReset();
    mockUseItem.mockReset();
    mockUseItem.mockReturnValue({
      data: item,
      isLoading: false,
      isError: false,
      error: null,
    });
  });

  it('renders enrichment provenance, research reasons and conditional asks without certifying value', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, itemType: 'stamp', attributes: { catalogue_enrichment_v1: {
      schema_version: 1, title: 'Candidate commemorative', description: 'Design depicts a postal building.',
      fields: { issuer: 'India Post', issue_date: '1947-08-15' },
      field_evidence: { issuer: 'observed', issue_date: { provenance: 'reference', reason: 'Reference date; specimen match pending' } },
      identification: { status: 'tentative', reasons: ['Perforation needs inspection'] },
      valuation: { status: 'conditional_asking', low_inr: 100, high_inr: 200, basis: 'Dealer asking comparison', sources: [{ url: 'https://example.com/ask', title: 'Dealer listing', evidence_kind: 'asking' }] },
    } } }, isLoading: false, isError: false });
    render(<MemoryRouter><ItemDetailPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Candidate commemorative' })).toBeTruthy();
    expect(screen.getByText('Reference date; specimen match pending')).toBeTruthy();
    expect(screen.getByText('Perforation needs inspection')).toBeTruthy();
    expect(screen.getByText('₹100 – ₹200')).toBeTruthy();
    expect(screen.getByText(/Excluded from supported valuation totals/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Dealer listing' }).getAttribute('href')).toBe('https://example.com/ask');
  });

  it('renders medal observations and UUID-rooted breadcrumbs without inventing a price', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, domainId: '784c3978-7768-4556-bb34-00d259e7937b', attributes: { medal_catalogue_v1: { schema_version: 1, category: 'token', issuer: { literal: 'Municipal Board' }, event: 'Jubilee', year: 1911, ribbon: 'red blue', inscriptions: { obverse: 'JUBILEE' }, sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=1', page_number: 1, excerpt: 'Municipal Board JUBILEE' }], claims: [{ field: 'issuer', value: { literal: 'Municipal Board' }, claim_type: 'source_reported', source_ids: ['p1'] }, { field: 'inscriptions', value: { obverse: 'JUBILEE' }, claim_type: 'visual_observation', source_ids: ['p1'] }], critic: { caption_binding: 'supported' }, valuation: { estimated_value: null } } } }, isLoading: false, isError: false });
    render(<MemoryRouter><ItemDetailPage /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Medals & Tokens' }).getAttribute('href')).toBe('/domains/medals-tokens');
    expect(screen.getByText(/Source-page geometry checks do not certify physical identity or authenticity/)).toBeTruthy();
    expect(screen.getByText('Municipal Board')).toBeTruthy();
    expect(screen.getByText('JUBILEE')).toBeTruthy();
    expect(screen.queryByText('Estimated Market Value')).toBeNull();
  });

  it('keeps retained medal observations visible when generic enrichment is also present', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, domainSlug: 'medals-tokens', attributes: {
      medal_catalogue_v1: { schema_version: 1, category: 'War medal', year: '1919 (source-reported)', ribbon: 'Dark folded ribbon', sources: [{ source_id: 'p6', url: 'https://example.com/album.pdf#page=6', page_number: 6, excerpt: 'GEORGE V - 1919', evidence_type: 'supplied_album_visual_observation' }], critic: { caption_binding: 'supported' }, claims: [{ field: 'category', value: 'War medal', claim_type: 'source_reported', source_ids: ['p6'] }, { field: 'year', value: '1919 (source-reported)', claim_type: 'source_reported', source_ids: ['p6'] }, { field: 'ribbon', value: 'Dark folded ribbon', claim_type: 'visual_observation', source_ids: ['p6'] }], research_status: 'source_observed_external_match_held' },
      catalogue_enrichment_v1: { schema_version: 1, status: 'source_observed_candidate', sources: [], claims: [] },
    } }, isLoading: false, isError: false });
    render(<MemoryRouter><ItemDetailPage /></MemoryRouter>);
    expect(screen.getByText('1919 (source-reported)')).toBeTruthy();
    expect(screen.getByText('Dark folded ribbon')).toBeTruthy();
    expect(screen.getByText('GEORGE V - 1919')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Album source · page 6' }).getAttribute('href')).toBe('https://example.com/album.pdf#page=6');
    expect(screen.queryByText('Denomination')).toBeNull();
    expect(screen.queryByText(/Catalogue numbers/i)).toBeNull();
    expect(screen.getByText(/External reference matching: Not completed/)).toBeTruthy();
  });

  it('renders an edit link for admins', () => {
    mockUseAuth.mockReturnValue({ isAdmin: true });

    render(
      <MemoryRouter initialEntries={['/items/coin-1']}>
        <Routes>
          <Route path="/items/:itemId" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /edit item/i }).getAttribute('href')).toBe(
      '/admin/items/coin-1/edit',
    );
  });

  it('hides the edit link for non-admins', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });

    render(
      <MemoryRouter initialEntries={['/items/coin-1']}>
        <Routes>
          <Route path="/items/:itemId" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: /edit item/i })).toBeNull();
  });

  it('marks a weak guide price in red with an explicit caveat', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, metadata: { estimatedPriceInr: '5000', priceStatus: 'guide_reference' } }, isLoading: false, isError: false });
    render(<MemoryRouter initialEntries={['/items/coin-1']}><Routes><Route path="/items/:itemId" element={<ItemDetailPage />} /></Routes></MemoryRouter>);
    expect(screen.getByText('₹5,000').className).toContain('text-red-700');
    expect(screen.getByRole('status').textContent).toContain('specimen match unconfirmed');
  });

  it('shows an unpriced item as pending, not as ₹0', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    mockUseItem.mockReturnValue({ data: { ...item, metadata: { priceStatus: 'price_queued' } }, isLoading: false, isError: false });
    render(<MemoryRouter initialEntries={['/items/coin-1']}><Routes><Route path="/items/:itemId" element={<ItemDetailPage />} /></Routes></MemoryRouter>);
    expect(screen.getByText('Price not confirmed').className).toContain('text-red-700');
    expect(screen.queryByText('₹0')).toBeNull();
  });
});
