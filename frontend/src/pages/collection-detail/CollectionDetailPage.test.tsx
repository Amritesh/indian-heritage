import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ retryItems: vi.fn(), useItems: vi.fn(() => ({ data: { items: [], totalMatches: 1169 }, isError: false, error: null as unknown, refetch: vi.fn() })) }));
vi.mock('@/entities/collection/hooks/useCollections', () => ({ useCollection: () => ({ data: { id: 'album-2', slug: 'vol-ii', name: 'Volume II', displayName: 'Volume II', domainId: 'uuid-domain', domainSlug: 'stamps', itemCount: 1169, estimatedWorth: 0, sourceMedia: [{ downloadUrl: 'https://example.test/112.jpg', alt: 'Page 112', caption: 'Unresolved source page; identity unverified' }] } }) }));
vi.mock('@/entities/item/hooks/useCollectionItems', () => ({ useCollectionItems: mocks.useItems }));
import { CollectionDetailPage } from './CollectionDetailPage';
describe('stamp album integration', () => {
  it('preserves failed item queries and retries them without an empty-state claim', () => {
    mocks.useItems.mockReturnValueOnce({ data: { items: [], totalMatches: 1169 }, isError: true, error: { message: 'Upstream unavailable' }, refetch: mocks.retryItems });
    render(<MemoryRouter initialEntries={['/collections/vol-ii']}><Routes><Route path="/collections/:slug" element={<CollectionDetailPage />} /></Routes></MemoryRouter>);
    expect(screen.getByText('Upstream unavailable')).toBeTruthy();
    expect(screen.queryByText('No matching draft records')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.retryItems).toHaveBeenCalledOnce();
  });
  it('shows Stamps navigation, functional stamp filters and unverified source pages', () => {
    render(<MemoryRouter initialEntries={['/collections/vol-ii']}><Routes><Route path="/collections/:slug" element={<CollectionDetailPage />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Stamps' }).getAttribute('href')).toBe('/domains/stamps');
    expect(screen.getByRole('group', { name: 'Stamp filters' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'Birds' } });
    expect(mocks.useItems).toHaveBeenLastCalledWith(expect.objectContaining({ collectionSlug: 'vol-ii', philatelicFilters: { theme: 'Birds' } }));
    const evidence = screen.getByText('Album source pages — secondary evidence').closest('details');
    expect(evidence?.open).toBe(false);
    expect(screen.getByRole('heading', { name: 'Cropped draft records' })).toBeTruthy();
    fireEvent.click(screen.getByText('Album source pages — secondary evidence'));
    expect(screen.getByText('Unresolved source page; identity unverified')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open source page/ }).getAttribute('href')).toBe('https://example.test/112.jpg');
    expect(screen.queryByText('Est. Worth')).toBeNull();
  });
});
