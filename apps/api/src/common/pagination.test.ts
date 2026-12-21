import { describe, expect, it } from 'vitest';
import { columnClauses, paginationMeta, parseListQuery, parsePage } from './pagination.js';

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

  it('reads sort, order, and per-column filters', () => {
    const parsed = parseListQuery({
      page: '2',
      pageSize: '25',
      sort: 'name',
      order: 'asc',
      'col.name': 'Acme',
      'col.status': 'ACTIVE',
    });
    expect(parsed).toMatchObject({
      page: 2,
      skip: 25,
      sort: 'name',
      order: 'asc',
      columns: { name: 'Acme', status: 'ACTIVE' },
    });
    expect(
      columnClauses(parsed.columns, {
        name: (value) => ({ name: value }),
        status: (value) => ({ status: value }),
      }),
    ).toEqual([{ name: 'Acme' }, { status: 'ACTIVE' }]);
  });
});
