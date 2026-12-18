import type { Pagination } from '@qrew/types';
import { Button } from '@qrew/ui';

export function ListPager({
  pagination,
  noun,
  onPage,
}: {
  pagination: Pagination | null;
  noun: string;
  onPage: (page: number) => void;
}) {
  if (!pagination) {
    return null;
  }
  if (pagination.totalPages <= 1) {
    return (
      <p className="border-t border-border px-5 py-3 text-[13px] text-fg-secondary">
        {pagination.total} {noun}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-[13px] text-fg-secondary">
      <p>
        Page {pagination.page} of {pagination.totalPages} · {pagination.total} {noun}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>
          Previous
        </Button>
        <Button
          variant="secondary"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onPage(pagination.page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
