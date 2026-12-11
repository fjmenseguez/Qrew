import { describe, expect, it } from 'vitest';
import { healthLabel, healthTone } from './health.js';

describe('health presentation', () => {
  it('colors only the status value', () => {
    expect(healthTone('up')).toBe('text-success');
    expect(healthTone('down')).toBe('text-danger');
    expect(healthLabel('unknown')).toBe('Unknown');
  });
});
