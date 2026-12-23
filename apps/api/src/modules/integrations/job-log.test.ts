import { describe, expect, it } from 'vitest';
import { appendJobLog, readJobLog } from './job-log.js';

describe('job log', () => {
  it('keeps a rolling transcript of job events', () => {
    const settings: Record<string, string> = {};
    appendJobLog(settings, 'TR Account queued');
    appendJobLog(settings, 'TR Account page 1 upserted 400');
    const lines = readJobLog(settings);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('page 1 upserted 400');
  });
});
