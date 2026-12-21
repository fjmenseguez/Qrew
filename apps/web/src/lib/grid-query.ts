export type GridState = {
  page: number;
  sort: string | null;
  order: 'asc' | 'desc' | null;
  columns: Record<string, string>;
};

export const PAGE_SIZE = 25;

export const emptyGrid = (): GridState => ({
  page: 1,
  sort: null,
  order: null,
  columns: {},
});

export function toListParams(
  grid: GridState,
  extra: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    page: String(grid.page),
    pageSize: String(PAGE_SIZE),
    sort: grid.sort ?? undefined,
    order: grid.order ?? undefined,
    ...Object.fromEntries(
      Object.entries(grid.columns)
        .filter(([, value]) => value.trim())
        .map(([key, value]) => [`col.${key}`, value.trim()]),
    ),
    ...extra,
  };
}

export function nextSort(
  current: GridState,
  key: string,
): Pick<GridState, 'sort' | 'order' | 'page'> {
  if (current.sort !== key) {
    return { sort: key, order: 'asc', page: 1 };
  }
  if (current.order === 'asc') {
    return { sort: key, order: 'desc', page: 1 };
  }
  return { sort: null, order: null, page: 1 };
}

export function pageWindow(current: number, totalPages: number, radius = 2): number[] {
  if (totalPages <= 0) {
    return [];
  }
  const start = Math.max(1, current - radius);
  const end = Math.min(totalPages, current + radius);
  const pages: number[] = [];
  if (start > 1) {
    pages.push(1);
  }
  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }
  if (end < totalPages) {
    pages.push(totalPages);
  }
  return [...new Set(pages)];
}
