import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BlockingSpinner } from './blocking-spinner.js';

afterEach(() => {
  cleanup();
});

describe('BlockingSpinner', () => {
  it('exposes a blocking busy dialog', () => {
    render(<BlockingSpinner label="Loading timesheet" />);
    const overlay = screen.getByRole('alertdialog', { name: 'Loading timesheet' });
    expect(overlay.getAttribute('aria-busy')).toBe('true');
    expect(overlay.className).toContain('fixed');
    expect(overlay.className).toContain('inset-0');
  });
});
