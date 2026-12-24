import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ImageWithFallback } from '@/shared/ui/ImageWithFallback';

describe('ImageWithFallback', () => {
  it('tries a new image after the previous source failed', () => {
    const { rerender } = render(<ImageWithFallback src="https://example.com/missing.jpg" alt="Artifact" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('Image unavailable')).toBeTruthy();
    rerender(<ImageWithFallback src="https://example.com/available.jpg" alt="Artifact" />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://example.com/available.jpg');
  });
  it('converts storage references into browser-fetchable URLs', () => {
    render(<ImageWithFallback src="gs://archive-bucket/coins/front image.jpg" alt="Coin" />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://firebasestorage.googleapis.com/v0/b/archive-bucket/o/coins%2Ffront%20image.jpg?alt=media');
  });
  it('shows the full image by default without cropping', () => {
    render(<ImageWithFallback src="https://example.com/image.jpg" alt="Artifact" />);

    expect(screen.getByRole('img', { name: 'Artifact' }).className).toContain('object-contain');
  });

  it('still allows explicit cover behavior when requested', () => {
    render(
      <ImageWithFallback
        src="https://example.com/image.jpg"
        alt="Hero"
        objectFit="cover"
      />,
    );

    expect(screen.getByRole('img', { name: 'Hero' }).className).toContain('object-cover');
  });
});
