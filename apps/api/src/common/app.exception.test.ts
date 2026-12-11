import { describe, expect, it } from 'vitest';
import { HttpStatus } from '@nestjs/common';
import { AppException, moduleNotEnabled } from './app.exception.js';

describe('AppException', () => {
  it('uses stable machine-readable codes', () => {
    const error = moduleNotEnabled('RECRUITING');
    expect(error).toBeInstanceOf(AppException);
    expect(error.code).toBe('MODULE_NOT_ENABLED');
    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
  });
});
