export function parsePage(page?: string, pageSize?: string) {
  const parsedPage = Math.max(1, Number.parseInt(page ?? '1', 10) || 1);
  const parsedSize = Math.min(100, Math.max(1, Number.parseInt(pageSize ?? '25', 10) || 25));
  return { page: parsedPage, pageSize: parsedSize, skip: (parsedPage - 1) * parsedSize };
}

export function paginationMeta(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize) || 0,
  };
}
