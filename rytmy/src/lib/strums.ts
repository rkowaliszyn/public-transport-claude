// Strumming patterns: D = down with accent, d = down, u = up, - = rest. Grids of 8 (eighths) or 16 (sixteenths).

export type Hit = 'D' | 'd' | 'u' | '-';
export interface Strum {
  id: string;
  name: string;
  cells: Hit[];
  pm: boolean;
  builtin?: boolean;
}

const P = (s: string): Hit[] => s.split('') as Hit[];

export const PRESETS: Strum[] = [
  { id: 'b0', name: 'Ósemki, palm mute', cells: P('DdddDddd'), pm: true },
  { id: 'b1', name: 'Dół, dół, góra', cells: P('D-du-udu'), pm: false },
  { id: 'b2', name: 'Ćwierćnuty, otwarte', cells: P('D-d-D-d-'), pm: false },
  { id: 'b3', name: 'Ósemki dół i góra', cells: P('DuduDudu'), pm: false },
  { id: 'b4', name: 'Synkopa', cells: P('D--ud-du'), pm: false },
  { id: 'b5', name: 'Tylko mocne części', cells: P('D---D---'), pm: false },
  { id: 'b6', name: 'Przeciąg, na „i”', cells: P('-D-D-D-D'), pm: true },
  { id: 'b7', name: 'Pompa z pauzą', cells: P('Dd-dDd-u'), pm: true },
  { id: 'b8', name: 'Akcent na 2 i 4', cells: P('d-Dud-Du'), pm: false },
].map((s) => ({ ...s, builtin: true }));

/** "D-du-udu" -> cells. Accepts arrows, dots/underscores for rests and whitespace. Returns null when invalid. */
export function parseStrumText(s: string): Hit[] | null {
  const map: Record<string, Hit> = { D: 'D', d: 'd', '↓': 'd', u: 'u', U: 'u', '↑': 'u', '-': '-', '.': '-', _: '-', '·': '-' };
  const out: Hit[] = [];
  for (const ch of String(s || '').replace(/\s+/g, '')) {
    const m = map[ch];
    if (!m) return null;
    out.push(m);
  }
  return out.length === 8 || out.length === 16 ? out : null;
}

export const strumToString = (cells: readonly Hit[]) => cells.join('');

/** Count labels under the grid: 1 & 2 & 3 & 4 & (8) or 1 e & a ... (16). */
export function countLabels(len: number): string[] {
  return len === 16
    ? ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a']
    : ['1', '&', '2', '&', '3', '&', '4', '&'];
}

export const HIT_SYMBOL: Record<Hit, string> = { D: '↓', d: '↓', u: '↑', '-': '·' };
export const HIT_LABEL: Record<Hit, string> = { D: 'dół z akcentem', d: 'dół', u: 'góra', '-': 'pauza' };
const CYCLE: Hit[] = ['-', 'D', 'd', 'u'];
export const nextHit = (h: Hit): Hit => CYCLE[(CYCLE.indexOf(h) + 1) % CYCLE.length];

/** Re-grid a pattern between 8 and 16 cells without losing the rhythm. */
export function regrid(cells: readonly Hit[], len: 8 | 16): Hit[] {
  if (cells.length === len) return cells.slice();
  if (len === 16) return cells.flatMap((c) => [c, '-' as Hit]);
  return Array.from({ length: 8 }, (_, k) => cells[k * 2]);
}

/** Resolve a stored strum string to a Strum (preset match keeps the name and palm mute flag). */
export function strumFromString(s: string, custom: Strum[] = []): Strum | null {
  const cells = parseStrumText(s);
  if (!cells) return null;
  const str = strumToString(cells);
  const hit = [...PRESETS, ...custom].find((p) => strumToString(p.cells) === str);
  return hit ? { ...hit } : { id: 'adhoc', name: 'Własne bicie', cells, pm: false };
}
