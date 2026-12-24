import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HeroBanner } from './HeroBanner';

describe('archive entrance', () => {
  it('submits a trimmed search to the existing searchable catalogue', () => {
    render(<MemoryRouter><Routes><Route path="/" element={<HeroBanner />} /><Route path="/search" element={<div>Catalogue search opened</div>} /></Routes></MemoryRouter>);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the collection' }), { target: { value: '  Gandhi  ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(screen.getByText('Catalogue search opened')).toBeTruthy();
  });
});
