import { describe, expect, it } from 'vitest';
import { pageWindow } from '../lib/grid-query.js';

describe('pageWindow', () => {
  it('includes current ±2 and first/last', () => {
    expect(pageWindow(5, 12)).toEqual([1, 3, 4, 5, 6, 7, 12]);
    expect(pageWindow(1, 8)).toEqual([1, 2, 3, 8]);
    expect(pageWindow(8, 8)).toEqual([1, 6, 7, 8]);
  });
});
