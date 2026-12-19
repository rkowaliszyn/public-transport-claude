import type { Entry, Stamped } from './types';

/** Merge two lists by id. The newer `updatedAt` wins; on a tie the local copy stays. Tombstones are kept. */
export function mergeById<T extends Stamped>(local: readonly T[], remote: readonly T[]): T[] {
  const map = new Map<string, T>();
  for (const r of remote) map.set(r.id, r);
  for (const l of local) {
    const r = map.get(l.id);
    if (!r || l.updatedAt >= r.updatedAt) map.set(l.id, l);
  }
  return [...map.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Deterministic file content: sorted by id, 2-space indent, trailing newline. */
export function serialize<T extends Stamped>(items: readonly T[]): string {
  const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify(sorted, null, 2) + '\n';
}

export function parseList<T extends Stamped>(text: string): T[] {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? (v.filter((x) => x && typeof x.id === 'string' && typeof x.updatedAt === 'string') as T[]) : [];
  } catch {
    return [];
  }
}

export const monthOf = (e: Pick<Entry, 'date'>) => e.date.slice(0, 7);
export const historyPath = (month: string) => `history/${month}.json`;

/* ---------- notes as Markdown with a readable frontmatter ---------- */

export function noteToMd(e: Entry, text: string): string {
  const fm = [
    '---',
    `key: ${e.key || '-'}`,
    `mode: ${e.mode || '-'}`,
    `chords: ${e.chords.join(' | ')}`,
    `bpm: ${e.bpm}`,
    '---',
    '',
  ].join('\n');
  return fm + text.replace(/\s+$/, '') + '\n';
}

/** Strip the frontmatter, return only the note body. */
export function mdToNote(md: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(md);
  return (m ? md.slice(m[0].length) : md).replace(/^\r?\n/, '').replace(/\s+$/, '');
}
