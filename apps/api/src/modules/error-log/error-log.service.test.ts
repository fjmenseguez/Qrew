import { describe, expect, it } from 'vitest';
import { sanitizePayload } from './error-log.service.js';

describe('sanitizePayload', () => {
  it('redacts secrets and keeps the rest of the record', () => {
    expect(
      sanitizePayload({
        Id: 'a0A1',
        Name: 'Platform',
        apiKey: '00Dsecret',
        nested: { password: 'hunter2', hours: 8 },
      }),
    ).toEqual({
      Id: 'a0A1',
      Name: 'Platform',
      apiKey: '[redacted]',
      nested: { password: '[redacted]', hours: 8 },
    });
  });
});
