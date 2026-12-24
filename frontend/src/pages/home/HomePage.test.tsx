import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: { items: 17, collections: 3, materials: 2, totalWorth: null }, isLoading: false }) }));
vi.mock('@/entities/collection/hooks/useCollections', () => ({ useCollections: () => ({ data: [{ heroImage: 'https://example.org/collection.png', displayName: 'An actual collection' }] }) }));
vi.mock('@/features/home/components/FeaturedHighlights', () => ({ FeaturedHighlights: () => null }));
vi.mock('@/features/home/components/HomeSpotlight', () => ({ HomeSpotlight: () => null }));
import { HomePage } from './HomePage';
describe('collection landing page', () => {
  it('uses actual collection imagery and labels records and reported estimates honestly', () => {
    render(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(screen.getByRole('img', { name: 'An actual collection' }).getAttribute('src')).toBe('https://example.org/collection.png');
    expect(screen.getByText('Catalogue records')).toBeTruthy();
    expect(screen.queryByText('Artifacts')).toBeNull();
    expect(screen.getByText('Reported estimates')).toBeTruthy();
  });
});
