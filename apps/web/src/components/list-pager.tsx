import type { Pagination } from '@qrew/types';
import { Button } from '@qrew/ui';
import { pageWindow } from '../lib/grid-query.js';

export function ListPager({
  pagination,
  noun,
  onPage,
}: {
  pagination: Pagination | null;
  noun: string;
  onPage: (page: number) => void;
}) {
  if (!pagination || pagination.total === 0) {
    return null;
  }
  const from = (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.page * pagination.pageSize, pagination.total);
  const pages = pageWindow(pagination.page, pagination.totalPages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] text-fg-secondary">
      <p>
        Showing {from.toLocaleString()}–{to.toLocaleString()} of {pagination.total.toLocaleString()} {noun}
      </p>
      {pagination.totalPages > 1 ? (
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="secondary" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>
            Previous
          </Button>
          {pages.map((page, index) => {
            const previous = pages[index - 1];
            const gap = previous != null && page - previous > 1;
            return (
              <span key={page} className="flex items-center gap-1">
                {gap ? <span className="px-1 text-fg-muted">…</span> : null}
                <Button
                  variant={page === pagination.page ? 'primary' : 'secondary'}
                  aria-current={page === pagination.page ? 'page' : undefined}
                  onClick={() => onPage(page)}
                >
                  {page}
                </Button>
              </span>
            );
          })}
          <Button
            variant="secondary"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => onPage(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
