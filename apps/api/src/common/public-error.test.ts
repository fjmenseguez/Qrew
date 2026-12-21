import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { validationError } from './app.exception.js';
import { publicErrorFromUnknown } from './public-error.js';

describe('publicErrorFromUnknown', () => {
  it('keeps AppException messages', () => {
    expect(publicErrorFromUnknown(validationError('month must use YYYY-MM format.'))).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'month must use YYYY-MM format.',
    });
  });

  it('joins class-validator messages', () => {
    const error = new BadRequestException({
      statusCode: 400,
      message: ['title should not be empty', 'openings must be a number'],
      error: 'Bad Request',
    });
    expect(publicErrorFromUnknown(error).message).toContain('title should not be empty');
    expect(publicErrorFromUnknown(error).code).toBe('VALIDATION_ERROR');
  });

  it('explains Prisma unique and missing-schema errors', () => {
    expect(
      publicErrorFromUnknown({
        code: 'P2002',
        message: 'Unique constraint failed',
        meta: { modelName: 'TalentProfile', target: ['organization_id', 'email'] },
      }).message,
    ).toBe('Duplicate record (TalentProfile) [organization_id, email].');
    expect(
      publicErrorFromUnknown({
        code: 'P2022',
        message: 'The column `bill_rate` does not exist in the current database.',
        meta: { modelName: 'DeliveryProject' },
      }).message,
    ).toContain('missing a table or column');
  });

  it('returns the real Error message instead of a generic 500', () => {
    expect(publicErrorFromUnknown(new Error('deliveryProject.findMany is not a function')).message).toBe(
      'deliveryProject.findMany is not a function',
    );
  });

  it('redacts secrets in unexpected errors', () => {
    expect(
      publicErrorFromUnknown(new Error('connect postgres://user:pass@host/db failed')).message,
    ).toContain('[redacted-db-url]');
  });
});
