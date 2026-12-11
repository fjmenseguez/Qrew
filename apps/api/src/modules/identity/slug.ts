import { randomBytes } from 'node:crypto';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyOrganizationName(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'workspace';
}

export function isValidSlug(slug: string): boolean {
  return slug.length >= 2 && slug.length <= 63 && SLUG_PATTERN.test(slug);
}

export function withSlugSuffix(base: string): string {
  const suffix = randomBytes(2).toString('hex');
  return `${base.slice(0, 58)}-${suffix}`;
}
