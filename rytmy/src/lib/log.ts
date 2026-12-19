// Event log kept in memory for debugging. Hidden behind 5 taps on the title. Never records the GitHub token.
const lines: string[] = [];
const t0 = Date.now();
const listeners = new Set<() => void>();

function fmt(a: unknown): string {
  if (a instanceof Error) return a.message;
  if (typeof a === 'string') return a;
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
}

export function log(...args: unknown[]): void {
  const s = `+${((Date.now() - t0) / 1000).toFixed(2)}s ${args.map(fmt).join(' ')}`;
  // Defence in depth: scrub anything that looks like a GitHub token.
  const clean = s.replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[token]');
  lines.push(clean);
  if (lines.length > 300) lines.shift();
  listeners.forEach((l) => l());
}
export const getLog = () => lines.join('\n');
export function subscribeLog(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function installGlobalLogging(): void {
  window.addEventListener('error', (e) => log('BŁĄD', e.message, (e.filename || '').split('/').pop() + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => log('BŁĄD obietnicy', e.reason));
  log('start', `okno ${innerWidth}x${innerHeight}`, navigator.userAgent.slice(0, 80));
}
