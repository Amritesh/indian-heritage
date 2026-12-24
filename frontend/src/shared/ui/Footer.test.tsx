import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { Footer } from './Footer';

it('describes the archive without unsupported museum-grade certainty', () => {
  render(<MemoryRouter><Footer /></MemoryRouter>);
  expect(screen.queryByText(/museum-grade/)).toBeNull();
  expect(screen.getByText(/photographs, catalogue records, and source material/)).toBeTruthy();
});
