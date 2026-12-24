import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CollectionFilters } from '@/features/collection-browser/components/CollectionFilters';

describe('CollectionFilters', () => {
  it('names the search control and supports keyboard search and sorting', async () => {
    const user = userEvent.setup();
    const search = vi.fn();
    const sort = vi.fn();
    render(<CollectionFilters searchValue="" onSearchChange={search} sort="featured" onSortChange={sort} />);
    const input = screen.getByRole('searchbox', { name: 'Search within this collection' });
    await user.tab();
    expect(document.activeElement).toBe(input);
    await user.keyboard('a');
    expect(search).toHaveBeenCalledWith('a');
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Sort by' }));
    await user.selectOptions(document.activeElement as HTMLSelectElement, 'title');
    expect(sort).toHaveBeenCalledWith('title');
  });
  it('shows only search and sort controls', () => {
    render(
      <CollectionFilters
        searchValue=""
        onSearchChange={vi.fn()}
        sort="featured"
        onSortChange={vi.fn()}
      />,
    );

    expect(screen.getByPlaceholderText('Search within this collection...')).toBeTruthy();
    expect(screen.getByText('Sort by')).toBeTruthy();
    expect(screen.queryByText('Materiality')).toBeNull();
    expect(screen.queryByText('All materials')).toBeNull();
  });
});
