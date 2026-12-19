import type { Entry, Note } from '../data/types';

/** One TSV row per saved entry, columns as in the old "wiersz do bazy". Tabs and newlines in text become spaces. */
export function toTsv(entries: Entry[], notes: Record<string, Note>): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();
  const head = ['data', 'tonacja', 'progresja w stopniach', 'akordy', 'bicie', 'tempo', 'charakter', 'ocena', 'wniosek'].join('\t');
  const rows = entries
    .filter((e) => !e.deleted)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((e) =>
      [
        e.date,
        e.key ? `${e.key} ${e.mode}` : '',
        e.degrees.map((d) => (Array.isArray(d) ? d.join('+') : d)).join(' | '),
        e.chords.join(' | '),
        `${e.strumName ?? ''} (${e.strum})`.trim(),
        e.bpm,
        clean(notes[e.id]?.text ?? ''),
        e.rating,
        clean(e.conclusion),
      ].join('\t'),
    );
  return [head, ...rows].join('\n');
}
