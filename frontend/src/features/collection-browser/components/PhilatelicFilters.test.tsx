import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { CollectionFilters } from './CollectionFilters';

describe('philatelic controls', () => {
  it('keeps candidate dates opt-in and emits stamp filter changes', () => {
    const change = vi.fn();
    render(<CollectionFilters searchValue="" onSearchChange={vi.fn()} sort="featured" onSortChange={vi.fn()} philatelicFilters={{}} onPhilatelicFiltersChange={change} />);
    expect((screen.getByLabelText('Include candidate dates (unconfirmed)') as HTMLInputElement).checked).toBe(false);
    fireEvent.change(screen.getByLabelText('Denomination'), { target: { value: '2 anna' } });
    expect(change).toHaveBeenCalledWith({ denomination: '2 anna' });
    expect(screen.getByLabelText('Theme')).toBeTruthy();
    expect(screen.getByLabelText('Observed condition')).toBeTruthy();
    expect(screen.getByLabelText('Issue year')).toBeTruthy();
    expect(screen.getByLabelText('Price status')).toBeTruthy();
  });
});
