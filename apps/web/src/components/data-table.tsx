import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Pagination } from '@qrew/types';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { GridState } from '../lib/grid-query.js';
import { nextSort } from '../lib/grid-query.js';
import { ListPager } from './list-pager.js';
import { TableSkeleton } from './page-skeleton.js';

export type DataColumn<T> = {
  key: string;
  header: string;
  sortable?: boolean;
  filterable?: boolean;
  align?: 'left' | 'right';
  className?: string;
  render: (row: T) => ReactNode;
};

export function DataTable<T>({
  columns,
  rows,
  loading,
  pagination,
  grid,
  noun,
  empty,
  emptyAction,
  rowKey,
  onGridChange,
}: {
  columns: DataColumn<T>[];
  rows: T[] | null;
  loading: boolean;
  pagination: Pagination | null;
  grid: GridState;
  noun: string;
  empty: ReactNode;
  emptyAction?: ReactNode;
  rowKey: (row: T) => string;
  onGridChange: (next: GridState) => void;
}) {
  const [draft, setDraft] = useState(grid.columns);
  const gridRef = useRef(grid);
  const onChangeRef = useRef(onGridChange);
  gridRef.current = grid;
  onChangeRef.current = onGridChange;
  useEffect(() => {
    setDraft(grid.columns);
  }, [grid.columns]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const current = gridRef.current;
      const same = Object.entries(draft).every(([key, value]) => (current.columns[key] ?? '') === (value ?? ''));
      const extra = Object.keys(current.columns).every((key) => key in draft || !current.columns[key]);
      if (same && extra) {
        return;
      }
      onChangeRef.current({ ...current, page: 1, columns: draft });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const showSkeleton = loading || rows == null;
  const isEmpty = !loading && rows != null && rows.length === 0;

  return (
    <>
      {isEmpty ? (
        <div className="px-5 py-10 text-center">
          <div className="text-[13px] text-fg-secondary">{empty}</div>
          {emptyAction ? <div className="mt-3">{emptyAction}</div> : null}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 z-[1] bg-surface">
              <tr className="text-[12px] font-medium text-fg-secondary">
                {columns.map((column) => {
                  const active = grid.sort === column.key;
                  const align = column.align === 'right' ? 'text-right' : 'text-left';
                  return (
                    <th key={column.key} className={`px-5 py-2 ${align} ${column.className ?? ''}`}>
                      {column.sortable === false ? (
                        <span>{column.header}</span>
                      ) : (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-fg"
                          onClick={() => onGridChange({ ...grid, ...nextSort(grid, column.key) })}
                        >
                          {column.header}
                          {active && grid.order === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                          ) : active && grid.order === 'desc' ? (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="h-3.5 w-3.5 text-fg-muted" aria-hidden />
                          )}
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
              <tr>
                {columns.map((column) => (
                  <th key={`${column.key}-filter`} className="px-5 pb-2">
                    {column.filterable === false ? null : (
                      <input
                        value={draft[column.key] ?? ''}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, [column.key]: event.target.value }))
                        }
                        placeholder="Filter"
                        aria-label={`Filter ${column.header}`}
                        className="h-8 w-full rounded-[10px] border border-border bg-muted px-2 text-[12px] font-normal text-fg"
                      />
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            {showSkeleton ? null : (
              <tbody>
                {rows.map((row) => (
                  <tr key={rowKey(row)} className="border-t border-border hover:bg-muted">
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={`px-5 py-3 ${column.align === 'right' ? 'text-right' : ''} ${column.className ?? ''}`}
                      >
                        {column.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
          {showSkeleton ? <TableSkeleton /> : null}
        </div>
      )}
      {!isEmpty ? (
        <ListPager
          pagination={pagination}
          noun={noun}
          onPage={(page) => onGridChange({ ...grid, page })}
        />
      ) : null}
    </>
  );
}
