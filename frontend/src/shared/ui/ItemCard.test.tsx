import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemCard } from '@/shared/ui/ItemCard';

const mockUseAuth = vi.fn();

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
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

const medalItem = { ...item, id: 'medal-1', title: 'Album medal', subtitle: '', period: '', location: '', materials: [], tags: [] };
const medalCatalogue = {
  schema_version: 1,
  year: '1911', category: 'medal', issuer: 'Municipal Board', event: 'Coronation',
  sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=1', page_number: 1 }],
  claims: Object.entries({ year: '1911', category: 'medal', issuer: 'Municipal Board', event: 'Coronation' })
    .map(([field, value]) => ({ field, value, claim_type: 'source_reported', source_ids: ['p1'] })),
  critic: { caption_binding: 'supported' },
};

describe('ItemCard', () => {
  it.each([
    { domainSlug: 'medals-tokens' },
    { domainId: '784c3978-7768-4556-bb34-00d259e7937b' },
  ])('shows source-supported medal summary using resolved domain %j', domain => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, ...domain, attributes: { medal_catalogue_v1: medalCatalogue } }} /></MemoryRouter>);
    for (const value of ['Year: 1911', 'Category: Medal', 'Issuer: Municipal Board', 'Event: Coronation']) {
      expect(screen.getByText(value)).toBeTruthy();
    }
    expect(screen.getAllByText('Source-reported · not authenticated')).toHaveLength(1);
    const provenance = screen.getByText('Source-reported · not authenticated');
    expect(provenance.className).toContain('sr-only');
    expect(screen.getByRole('link', { name: 'Album medal' }).getAttribute('aria-describedby')).toBe(provenance.id);
    expect(screen.queryByText(/Undated/)).toBeNull();
  });
  it('renders a bounded readable source title without inventing attribution', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens',
      title: 'Source-reported: CORONATION COMMEMORATIVE MEDAL — ALBUM PAGE 12',
      subtitle: 'A long retained source caption. '.repeat(20), attributes: { medal_catalogue_v1: medalCatalogue },
    }} /></MemoryRouter>);
    const title = screen.getByRole('heading', { name: 'Coronation commemorative medal — album page 12' });
    expect(title.className).toContain('line-clamp-2');
    expect(screen.queryByText('A long retained source caption. '.repeat(20).trim())).toBeNull();
    expect(screen.getByText('Source-reported · not authenticated').className).toContain('sr-only');
    expect(screen.queryByText('Valuation pending')).toBeNull();
    expect(screen.getByText('Issuer: Municipal Board').className).toContain('line-clamp-1');
    expect(screen.getByText('Issuer: Municipal Board').parentElement?.className).toContain('grid-cols-2');
    expect(screen.getByRole('img', { name: 'Coin image' })).toBeTruthy();
  });

  it('removes caption provenance prefixes from the display title while retaining the source title', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    const sourceTitle = 'Source-captioned: CORONATION MEDAL';
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', title: sourceTitle,
      attributes: { medal_catalogue_v1: medalCatalogue },
    }} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Coronation medal' }).getAttribute('title')).toBe(sourceTitle);
    expect(screen.getAllByText('Source-reported · not authenticated')).toHaveLength(1);
  });

  it('uses compact category typography and keeps generic tags and material guesses off medal cards', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    const category = 'Source-reported: coronation medal';
    const catalogue = { ...medalCatalogue, category, claims: medalCatalogue.claims.map(claim => claim.field === 'category' ? { ...claim, value: category } : claim) };
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', tags: ['Old album tag'], materials: ['Gold'], attributes: { medal_catalogue_v1: catalogue } }} /></MemoryRouter>);
    expect(screen.getByText('Category: Coronation medal').getAttribute('title')).toBe(`Classification: ${category}`);
    expect(screen.queryByText('Old album tag')).toBeNull();
    expect(screen.queryByText('Gold')).toBeNull();
    expect(screen.getByRole('heading').className).toContain('min-h-[3rem]');
    expect(screen.getByRole('img').parentElement?.className).toContain('h-56');
  });

  it.each([0, 12500])('does not repeat valuation status or show unsupported generic price %s', price => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens',
      estimatedPriceMin: price, estimatedPriceMax: price, estimatedPriceAvg: price,
      attributes: { estimated_public_price_avg: price, medal_catalogue_v1: { ...medalCatalogue, valuation: { amount_inr: price } } },
    }} /></MemoryRouter>);
    expect(screen.queryByText('Valuation pending')).toBeNull();
    expect(screen.queryByText(/₹|12,500|12500/)).toBeNull();
  });

  it('does not let generic stamp enrichment override a medal title or summary', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', attributes: {
      medal_catalogue_v1: medalCatalogue,
      catalogue_enrichment_v1: { schema_version: 1, title: 'Candidate postal issue', fields: { issue_date: '1947-08-15' }, field_evidence: { issue_date: 'reference' } },
    } }} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Album medal' })).toBeTruthy();
    expect(screen.queryByText('Candidate postal issue')).toBeNull();
    expect(screen.queryByText(/1947-08-15/)).toBeNull();
    expect(screen.getByText('Year: 1911')).toBeTruthy();
  });

  it.each([
    {},
    { ...medalCatalogue, schema_version: '1' },
    { ...medalCatalogue, schema_version: 2 },
    { ...medalCatalogue, claims: [] },
    { ...medalCatalogue, sources: [{ source_id: 'p1', url: 'https://example.com/album.pdf#page=2', page_number: 1 }] },
    { ...medalCatalogue, sources: [medalCatalogue.sources[0], medalCatalogue.sources[0]] },
    { ...medalCatalogue, claims: medalCatalogue.claims.map(claim => ({ ...claim, value: 'Unsupported' })) },
    { ...medalCatalogue, critic: { caption_binding: 'unsupported' } },
    { ...medalCatalogue, critic: { caption_binding: 'supported', unsupported_fields: ['year', 'category', 'issuer', 'event'] } },
  ])('keeps unsupported medal summary values unconfirmed (case %#)', catalogue => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', period: 'Generic period', location: 'Generic location', attributes: { medal_catalogue_v1: catalogue } }} /></MemoryRouter>);
    expect(screen.getByText('Catalogue details unconfirmed')).toBeTruthy();
    const provenance = screen.getByText('Unconfirmed caption association · not authenticated');
    expect(screen.getByRole('link', { name: 'Album medal' }).getAttribute('aria-describedby')).toBe(provenance.id);
    expect(screen.queryByText(/1911|Municipal Board|Coronation|Classification: medal|Generic period|Generic location|Undated/)).toBeNull();
    expect(screen.queryByText(/Source-reported/)).toBeNull();
  });

  it.each(['uncertain', undefined])('labels unconfirmed caption association without certifying history (%s)', caption_binding => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', attributes: { medal_catalogue_v1: { ...medalCatalogue, critic: { caption_binding } } } }} /></MemoryRouter>);
    expect(screen.getByText('Year: 1911')).toBeTruthy();
    expect(screen.getAllByText('Unconfirmed caption association · not authenticated')).toHaveLength(1);
    expect(screen.queryByText('Source-reported · not authenticated')).toBeNull();
  });

  it('preserves visual observation labels and suppresses critic-excluded fields', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...medalItem, domainSlug: 'medals-tokens', attributes: { medal_catalogue_v1: {
      ...medalCatalogue, claims: medalCatalogue.claims.map(claim => ({ ...claim, claim_type: 'visual_observation' })),
      critic: { caption_binding: 'supported', unsupported_fields: ['issuer'] },
    } } }} /></MemoryRouter>);
    expect(screen.getAllByText('Visual observation · not authenticated')).toHaveLength(1);
    expect(screen.queryByText(/Municipal Board/)).toBeNull();
  });

  it.each(['coin', 'banknote', 'stamp'])('preserves non-medal metadata despite medal-looking collection names (%s)', itemType => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...item, itemType, collectionName: 'Medals and Tokens', collectionSlug: 'medals-tokens', domainSlug: 'coins', attributes: { medal_catalogue_v1: medalCatalogue } }} /></MemoryRouter>);
    expect(screen.getByText(/1556-1605.*Agra/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: item.title })).toBeTruthy();
    expect(screen.queryByText('Year: 1911')).toBeNull();
    expect(screen.queryByText('Valuation pending')).toBeNull();
    expect(screen.queryByText(/not authenticated/)).toBeNull();
    expect(screen.getByRole('heading', { name: item.title }).className).toBe('museum-card-title');
  });

  it('keeps tag navigation outside the labelled object link', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={item} tagHrefBuilder={(tag) => `/collections/mughals?tag=${tag}`} /></MemoryRouter>);
    const objectLink = screen.getByRole('link', { name: item.title });
    const tagLink = screen.getByRole('link', { name: 'Akbar' });
    expect(objectLink.getAttribute('href')).toBe('/items/coin-1');
    expect(tagLink.getAttribute('href')).toBe('/collections/mughals?tag=Akbar');
    expect(objectLink.contains(tagLink)).toBe(false);
    expect(objectLink.querySelector('button, a')).toBeNull();
  });
  it.each(['stamp', 'coin', 'banknote'] as const)('limits draft identity disclosure to stamps (%s)', (itemType) => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...item, itemType }} /></MemoryRouter>);
    const notice = screen.queryByText(/Uncertain crop · individual separation needs review/i);
    if (itemType === 'stamp') expect(notice).not.toBeNull();
    else expect(notice).toBeNull();
  });

  it('shows the researched title and labels reference dates without treating them as confirmed', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });
    render(<MemoryRouter><ItemCard item={{ ...item, itemType: 'stamp', attributes: { catalogue_enrichment_v1: {
      schema_version: 1, title: 'Candidate postal issue', fields: { issue_date: '1947-08-15' }, field_evidence: { issue_date: 'reference' },
    } } }} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Candidate postal issue' })).toBeTruthy();
    expect(screen.getByText(/1947-08-15 · reference/)).toBeTruthy();
  });

  beforeEach(() => {
    mockUseAuth.mockReset();
  });

  it('renders an edit link for admins', () => {
    mockUseAuth.mockReturnValue({ isAdmin: true });

    render(
      <MemoryRouter>
        <ItemCard item={item} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /edit/i }).getAttribute('href')).toBe(
      '/admin/items/coin-1/edit',
    );
  });

  it('hides the edit link for non-admins', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });

    render(
      <MemoryRouter>
        <ItemCard item={item} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: /edit/i })).toBeNull();
  });
});
