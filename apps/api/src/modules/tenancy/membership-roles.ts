/** Stable display order for membership role keys in API responses and UI. */
export function sortRoleKeys(keys: string[]): string[] {
  const order = ['admin', 'manager', 'recruiter', 'sales', 'employee'];
  const rank = new Map(order.map((key, index) => [key, index]));
  return [...new Set(keys.map((key) => key.trim().toLowerCase()).filter(Boolean))].sort(
    (a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99),
  );
}