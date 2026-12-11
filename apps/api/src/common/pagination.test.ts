import { describe, expect, it } from 'vitest';
import { paginationMeta, parsePage } from './pagination.js';

describe('pagination', () => {
  it('clamps page size and computes offsets', () => {
    expect(parsePage('0', '500')).toEqual({ page: 1, pageSize: 100, skip: 0 });
    expect(paginationMeta(2, 25, 60)).toEqual({
      page: 2,
      pageSize: 25,
      total: 60,
      totalPages: 3,
    });
  });
});
