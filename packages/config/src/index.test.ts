import { describe, expect, it } from 'vitest';
import { loadEnv, redisConnection } from './index.js';

describe('loadEnv', () => {
  it('applies local development defaults', () => {
    const env = loadEnv({});
    expect(env.API_PORT).toBe(3001);
    expect(env.DATABASE_URL).toContain('localhost:5433');
  });
});

describe('redisConnection', () => {
  it('parses host, port and password from a redis URL', () => {
    expect(redisConnection('redis://:secret@127.0.0.1:6380')).toEqual({
      host: '127.0.0.1',
      port: 6380,
      password: 'secret',
    });
  });
});
