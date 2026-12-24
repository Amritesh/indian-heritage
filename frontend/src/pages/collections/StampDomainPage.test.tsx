import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
const rows = ['a', 'b', 'c'].map((id, index) => ({ id, canonicalId: id, collectionId: id, collectionSlug: id, collectionName: `Album ${id}`, title: `Stamp ${id}`, itemType: 'stamp', attributes: { candidate_metadata: { theme: index === 1 ? 'Birds' : 'Flowers' } }, philatelicProfile: null }));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: rows, isLoading: false, error: null }) }));
vi.mock('@/entities/item/api/itemService', () => ({ sortItems: (items: unknown[]) => items }));
vi.mock('@/shared/ui/ItemCard', () => ({ ItemCard: ({ item }: { item: { title: string } }) => <div>{item.title}</div> }));
import { StampDomainPage } from './StampDomainPage';
describe('all-album stamp browser', () => {
  it('searches metadata across albums and allows narrowing to one album', () => {
    render(<MemoryRouter><StampDomainPage /></MemoryRouter>);
    expect(screen.getByRole('status').textContent).toContain('3 matching draft records');
    fireEvent.change(screen.getByPlaceholderText('Search stamps and metadata...'), { target: { value: 'Birds' } });
    expect(screen.getByRole('status').textContent).toContain('1 matching draft records');
    expect(screen.getByText('Stamp b')).toBeTruthy();
    expect(screen.queryByText('Stamp a')).toBeNull();
    fireEvent.change(screen.getByLabelText('Album'), { target: { value: 'a' } });
    expect(screen.getByRole('status').textContent).toContain('0 matching draft records');
    expect(screen.getByRole('link', { name: 'Album a' }).getAttribute('href')).toBe('/collections/a');
  });
});
