import { describe, expect, it } from 'vitest';
import { cn } from './cn.js';

describe('cn', () => {
  it('merges tailwind classes without duplicates', () => {
    expect(cn('px-2', 'px-4', 'text-fg')).toBe('px-4 text-fg');
  });
});
