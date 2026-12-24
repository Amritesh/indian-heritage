import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { SearchPage } from './SearchPage';

it('provides named catalogue search and sort controls without a nonfunctional shortcut', () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SearchPage /></MemoryRouter></QueryClientProvider>);
  expect(screen.getByRole('searchbox', { name: 'Search catalogue records' })).toBeTruthy();
  expect(screen.getByRole('combobox', { name: 'Sort results' })).toBeTruthy();
  expect(screen.queryByText('Cmd + K')).toBeNull();
});
