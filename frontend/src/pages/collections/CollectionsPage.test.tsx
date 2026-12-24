import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/entities/collection/hooks/useCollections', () => ({ useCollections: () => ({ data: [
  { id: 'coin', slug: 'coins', displayName: 'Coin collection', domainSlug: 'coins', domainName: 'Coins', itemCount: 4 },
  { id: 'stamp', slug: 'album', displayName: 'Stamp album', domainSlug: 'stamps', domainName: 'Stamps', itemCount: 9 },
] }) }));
vi.mock('@/shared/ui/CollectionCard', () => ({ CollectionCard: ({ collection }: { collection: { displayName: string } }) => <article>{collection.displayName}</article> }));
import { CollectionsPage } from './CollectionsPage';
describe('collection browsing', () => {
  it('filters by domain and search, and restores all collections', () => {
    render(<MemoryRouter><CollectionsPage /></MemoryRouter>);
    expect(screen.queryByText(/architecture supports/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Stamps/ }));
    expect(screen.queryByText('Coin collection')).toBeNull();
    expect(screen.getByText('Stamp album')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a collection' }), { target: { value: 'missing' } });
    expect(screen.getByText('No matching collections')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText('Coin collection')).toBeTruthy();
    expect(screen.getByText('Stamp album')).toBeTruthy();
  });
});
