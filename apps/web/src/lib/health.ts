import type { ServiceHealth } from '@qrew/types';

export function healthTone(status: ServiceHealth): 'text-success' | 'text-danger' | 'text-fg' {
  if (status === 'up') {
    return 'text-success';
  }
  if (status === 'down') {
    return 'text-danger';
  }
  return 'text-fg';
}

export function healthLabel(status: ServiceHealth): string {
  if (status === 'up') {
    return 'Up';
  }
  if (status === 'down') {
    return 'Down';
  }
  return 'Unknown';
}
