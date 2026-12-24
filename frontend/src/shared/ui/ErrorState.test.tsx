import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ErrorState } from './ErrorState';

describe('archive loading failure', () => {
  it('keeps plain Supabase error details and offers retry', () => {
    const retry = vi.fn();
    render(<ErrorState error={{ message: 'Failed to fetch', code: 'NETWORK' }} onRetry={retry} />);
    expect(screen.getByText(/Failed to fetch/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('heading').textContent).toBe('Unable to load this page');
  });
});
