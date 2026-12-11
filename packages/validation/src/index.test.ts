import { describe, expect, it } from 'vitest';
import { paginationQuerySchema } from './index.js';

describe('paginationQuerySchema', () => {
  it('caps page size at 100', () => {
    const parsed = paginationQuerySchema.safeParse({ page: 1, pageSize: 500 });
    expect(parsed.success).toBe(false);
  });
});
