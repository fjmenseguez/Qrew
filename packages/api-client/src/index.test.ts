import { describe, expect, it } from 'vitest';
import { ApiClientError } from './index.js';

describe('ApiClientError', () => {
  it('preserves machine-readable error codes', () => {
    const error = new ApiClientError('nope', 'NOT_FOUND', 404, 'req-1');
    expect(error.code).toBe('NOT_FOUND');
    expect(error.status).toBe(404);
  });
});
