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

function firstString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export function parseListQuery(query: Record<string, string | string[] | undefined> = {}): {
  page: number;
  pageSize: number;
  skip: number;
  sort: string | null;
  order: 'asc' | 'desc' | null;
  columns: Record<string, string>;
} {
  const page = parsePage(firstString(query.page), firstString(query.pageSize));
  const orderRaw = firstString(query.order);
  const order = orderRaw === 'asc' || orderRaw === 'desc' ? orderRaw : null;
  const sort = firstString(query.sort)?.trim() || null;
  const columns: Record<string, string> = {};
  for (const [key, raw] of Object.entries(query)) {
    const value = firstString(raw)?.trim();
    if (key.startsWith('col.') && value) {
      columns[key.slice(4)] = value;
    }
  }
  return { ...page, sort, order, columns };
}

export function insensitiveContains(value: string) {
  return { contains: value, mode: 'insensitive' as const };
}

export function orderByField(
  sort: string | null,
  order: 'asc' | 'desc' | null,
  allowed: string[],
  fallback: Record<string, 'asc' | 'desc'>,
) {
  if (sort && order && allowed.includes(sort)) {
    return { [sort]: order };
  }
  return fallback;
}

export function columnClauses(
  columns: Record<string, string>,
  builders: Record<string, (value: string) => Record<string, unknown> | null>,
): Record<string, unknown>[] {
  const parts: Record<string, unknown>[] = [];
  for (const [key, value] of Object.entries(columns)) {
    const build = builders[key];
    if (!build) {
      continue;
    }
    const clause = build(value);
    if (clause) {
      parts.push(clause);
    }
  }
  return parts;
}
