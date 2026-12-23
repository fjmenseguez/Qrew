const JOB_LOG_KEY = 'jobLog';
const MAX_LINES = 80;

export function readJobLog(settings: Record<string, string>): string[] {
  return (settings[JOB_LOG_KEY] ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function appendJobLog(settings: Record<string, string>, line: string): string {
  const stamp = new Date().toISOString();
  const entry = `${stamp} ${line.replace(/\s+/g, ' ').trim()}`;
  const next = [...readJobLog(settings), entry].slice(-MAX_LINES);
  settings[JOB_LOG_KEY] = next.join('\n');
  console.info(`[qrew:job] ${entry}`);
  return settings[JOB_LOG_KEY];
}
