// Music theory helpers: modes, chord derivation, progression generation, block text parsing and transposition.
// Pure functions, no DOM. Ported from the original single-file starter.

export type ModeId = 'ionian' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'aeolian' | 'locrian';
/** One bar of a progression: 1, 2 or 4 degrees (1-7) splitting the bar evenly. */
export type BarDegrees = number[];

interface ModeDef {
  pl: string;
  iv: number[];
  progs: number[][];
}

export const MODES: Record<ModeId, ModeDef> = {
  ionian: { pl: 'jońska', iv: [0, 2, 4, 5, 7, 9, 11], progs: [[1, 5, 6, 4], [1, 4, 5, 4], [1, 6, 4, 5], [6, 4, 1, 5], [1, 4, 1, 5], [1, 3, 4, 5]] },
  dorian: { pl: 'dorycka', iv: [0, 2, 3, 5, 7, 9, 10], progs: [[1, 4, 1, 7], [1, 4, 7, 4], [1, 7, 4, 1], [1, 3, 4, 1], [1, 2, 4, 1]] },
  phrygian: { pl: 'frygijska', iv: [0, 1, 3, 5, 7, 8, 10], progs: [[1, 2, 1, 2], [1, 2, 7, 1], [1, 7, 2, 1], [1, 6, 7, 1], [1, 2, 3, 2]] },
  lydian: { pl: 'lidyjska', iv: [0, 2, 4, 6, 7, 9, 11], progs: [[1, 2, 1, 5], [1, 2, 5, 1], [1, 5, 2, 5], [1, 2, 6, 5], [1, 2, 3, 2]] },
  mixolydian: { pl: 'miksolidyjska', iv: [0, 2, 4, 5, 7, 9, 10], progs: [[1, 7, 4, 1], [1, 4, 7, 4], [1, 7, 4, 7], [1, 4, 1, 7], [1, 7, 6, 7], [1, 5, 7, 4]] },
  aeolian: { pl: 'eolska', iv: [0, 2, 3, 5, 7, 8, 10], progs: [[1, 7, 6, 7], [1, 6, 3, 7], [1, 4, 7, 1], [1, 3, 7, 6], [1, 6, 7, 1], [1, 4, 6, 7]] },
  locrian: { pl: 'lokrycka', iv: [0, 1, 3, 5, 6, 8, 10], progs: [[1, 2, 1, 2], [1, 2, 7, 1], [1, 3, 2, 1]] },
};
export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const modePl = (m: ModeId) => MODES[m].pl;
export function plToMode(pl: string): ModeId | null {
  return MODE_IDS.find((m) => MODES[m].pl === pl) ?? null;
}

/** Tonic names offered in the key panel (flats, as in the original). */
export const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NPC: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NAT = [0, 2, 4, 5, 7, 9, 11];
const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export const pcOf = (name: string): number | undefined => NPC[name];

export function pick<T>(a: readonly T[], rng: () => number = Math.random): T {
  return a[Math.floor(rng() * a.length)];
}

/** Spell the scale from a tonic name so each letter appears once (E.g. Db major: Db Eb F Gb Ab Bb C). */
export function spell(tonic: string, pcs: number[]): string[] {
  const li = LET.indexOf(tonic.charAt(0));
  return pcs.map((pc, i) => {
    const l = (li + i) % 7;
    let d = (((pc - NAT[l]) % 12) + 12) % 12;
    if (d > 6) d -= 12;
    const acc = d === 0 ? '' : d > 0 ? '#'.repeat(d) : 'b'.repeat(-d);
    return LET[l] + acc;
  });
}

export type Quality = '' | 'm' | 'dim' | 'aug';
export function triad(iv: number[], i: number): Quality {
  const r = iv[i];
  const t = (iv[(i + 2) % 7] - r + 12) % 12;
  const f = (iv[(i + 4) % 7] - r + 12) % 12;
  if (t === 4 && f === 7) return '';
  if (t === 3 && f === 7) return 'm';
  if (t === 3 && f === 6) return 'dim';
  return 'aug';
}
export function roman(d: number, q: Quality): string {
  const b = ROM[d - 1];
  if (q === '') return b;
  if (q === 'm') return b.toLowerCase();
  if (q === 'dim') return b.toLowerCase() + '°';
  return b + '+';
}

/** Degrees whose triad is plain major or minor (diminished/augmented are skipped when drawing). */
export function allowedDegrees(mode: ModeId): number[] {
  const iv = MODES[mode].iv;
  const r: number[] = [];
  for (let i = 0; i < 7; i++) {
    const q = triad(iv, i);
    if (q === '' || q === 'm') r.push(i + 1);
  }
  return r.includes(1) ? r : [1, 2, 3, 4, 5, 6, 7];
}

/** Draw a progression of `len` bars using exactly `k` unique chords, no immediate repeats, starting on I. */
export function genProg(mode: ModeId, k: number, len: number, rng: () => number = Math.random): number[] {
  const al = allowedDegrees(mode);
  const W: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 3, 6: 2, 7: 3 };
  k = Math.max(2, Math.min(k, al.length, len));
  let set: number[] = [1];
  for (let t = 0; t < 400; t++) {
    const pool = al.filter((d) => d !== 1);
    set = [1];
    while (set.length < k && pool.length) {
      let tot = 0;
      pool.forEach((d) => (tot += W[d] || 1));
      let r = rng() * tot;
      let i = 0;
      for (; i < pool.length - 1; i++) {
        r -= W[pool[i]] || 1;
        if (r <= 0) break;
      }
      set.push(pool.splice(i, 1)[0]);
    }
    const seq = [1];
    for (let j = 1; j < len; j++) seq.push(pick(set, rng));
    const uniq = new Set(seq);
    let adj = false;
    seq.forEach((d, x) => {
      if (x && d === seq[x - 1]) adj = true;
    });
    if (uniq.size === set.length && !adj) return seq;
  }
  return Array.from({ length: len }, (_, q) => set[q % set.length]);
}

export interface ProgOpts {
  /** Number of unique chords: 0 = any (3-4), otherwise 2..4. */
  uniq: 0 | 2 | 3 | 4;
  /** Number of bars. */
  len: 2 | 4 | 8;
}

export function rollProgression(mode: ModeId, o: ProgOpts, rng: () => number = Math.random): BarDegrees[] {
  const m = MODES[mode];
  let k = o.uniq;
  if (!k && o.len === 4) return pick(m.progs, rng).map((d) => [d]);
  if (!k) {
    const lo = Math.min(3, o.len);
    const hi = Math.min(4, o.len);
    k = (lo + Math.floor(rng() * (hi - lo + 1))) as 2 | 3 | 4;
  }
  if (k === 4 && o.len === 4) {
    const c = m.progs.filter((p) => new Set(p).size === 4);
    if (c.length) return pick(c, rng).map((d) => [d]);
  }
  return genProg(mode, k, o.len, rng).map((d) => [d]);
}

export interface ChordRef {
  /** Display name, e.g. "Am", "F#dim". */
  name: string;
  /** Root pitch class 0-11 (undefined when the root cannot be resolved). */
  pc: number;
  /** Degree 1-7 when the chord comes from a generated progression. */
  degree?: number;
  roman?: string;
}
export interface BarChords {
  chords: ChordRef[];
}

export interface Derived {
  names: string[];
  qualities: Quality[];
  scale: string[];
  /** Name of chord for each degree 1..7. */
  chordNames: string[];
}

export function derive(tonic: string, mode: ModeId): Derived {
  const m = MODES[mode];
  const pc = NPC[tonic] ?? 0;
  const pcs = m.iv.map((i) => (pc + i) % 12);
  const names = spell(tonic, pcs);
  const qualities = m.iv.map((_, i) => triad(m.iv, i));
  return { names, qualities, scale: names, chordNames: names.map((n, i) => n + qualities[i]) };
}

export function resolveBars(tonic: string, mode: ModeId, bars: BarDegrees[]): BarChords[] {
  const d = derive(tonic, mode);
  return bars.map((degs) => ({
    chords: degs.map((deg) => ({
      name: d.chordNames[deg - 1],
      pc: NPC[d.names[deg - 1]] ?? 0,
      degree: deg,
      roman: roman(deg, d.qualities[deg - 1]),
    })),
  }));
}

/** Index of the chord that sounds on beat `beat` (0-3) of a bar with `n` chords. */
export const chordIndexAt = (n: number, beat: number) => Math.min(n - 1, Math.floor((beat * n) / 4));

/** Merge neighbouring identical chord names (for compact displays). */
export function collapseNames(names: string[]): string[] {
  return names.filter((c, i) => !i || c !== names[i - 1]);
}

/** Power chord label: root + 5, slash bass ignored ("Am7" -> "A5", "C/G" -> "C5"). */
export function powerChord(name: string): string {
  const m = /^[A-G][#b]?/.exec(name);
  return m ? m[0] + '5' : name;
}

/* ---------- block text ---------- */

export interface ParsedChord {
  name: string;
  pc: number;
}
export interface ParsedBar {
  chords: ParsedChord[];
  ok: boolean;
  label: string;
  line: number;
}

export function parseChord(tok: string): ParsedChord | null {
  const m = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(tok);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2];
  const q = m[3];
  const root = letter + acc;
  if (!(root in NPC)) return null;
  if (q && !/^(m|M|min|maj|dim|aug|sus|add|[+\-°ø/(]|\d)/.test(q)) return null;
  return { name: root + q, pc: NPC[root] };
}

/** One line = one bar. Two chords on a line split the bar. A trailing "x2" repeats the bar. Dots are ignored. */
export function parseBlock(text: string): { bars: ParsedBar[]; errs: string[] } {
  const bars: ParsedBar[] = [];
  const errs: string[] = [];
  String(text || '')
    .split(/\r?\n/)
    .forEach((line, li) => {
      if (/^\s*(#|\/\/)/.test(line)) return;
      const s = line.replace(/[.…]+/g, ' ').trim();
      if (!s) return;
      const toks = s.split(/[\s,|]+/).filter(Boolean);
      let rep = 1;
      const mm = /^[x×*](\d+)$/i.exec(toks[toks.length - 1]);
      if (mm) {
        rep = Math.max(1, Math.min(16, +mm[1] || 1));
        toks.pop();
      }
      if (!toks.length) return;
      const cs: ParsedChord[] = [];
      let bad: string | null = null;
      toks.forEach((t) => {
        const c = parseChord(t);
        if (c) cs.push(c);
        else if (!bad) bad = t;
      });
      for (let r = 0; r < rep; r++) bars.push({ chords: cs, ok: !bad, label: toks.join(' '), line: li + 1 });
      if (bad) errs.push(`Linia ${li + 1}: nie rozumiem "${bad}"`);
    });
  return { bars, errs };
}

function transName(root: string, n: number, sharp: boolean): string {
  const pc = (((NPC[root] + n) % 12) + 12) % 12;
  return (sharp ? SHARP : FLAT)[pc];
}

export function transposeText(text: string, n: number): string {
  const body = String(text || '')
    .split(/\r?\n/)
    .filter((l) => !/^\s*(#|\/\/)/.test(l))
    .join('\n');
  const sharp = /(^|[\s,|])[A-Ga-g][#♯]/m.test(body);
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(#|\/\/)/.test(line)) return line;
      return line.replace(/(^|[\s,|])([A-Ga-g][#b♯♭]?[^\s,|]*)(?=$|[\s,|])/g, (all, sep: string, tok: string) => {
        if (!parseChord(tok)) return all;
        const m = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(tok)!;
        const acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2];
        const root = m[1].toUpperCase() + acc;
        const q = m[3].replace(/\/([A-Ga-g])([#b♯♭]?)/, (a0, l: string, ac: string) => {
          const a2 = ac === '♯' ? '#' : ac === '♭' ? 'b' : ac;
          const r2 = l.toUpperCase() + a2;
          return NPC[r2] === undefined ? a0 : '/' + transName(r2, n, sharp);
        });
        return sep + transName(root, n, sharp) + q;
      });
    })
    .join('\n');
}

export function firstRootPc(text: string): number | null {
  for (const line of String(text || '').split(/\r?\n/)) {
    if (/^\s*(#|\/\/)/.test(line)) continue;
    const toks = line.replace(/[.…]+/g, ' ').trim().split(/[\s,|]+/).filter(Boolean);
    for (const t of toks) {
      const c = parseChord(t);
      if (c) return c.pc;
    }
  }
  return null;
}

/** Transpose a whole block so its first chord lands on `target` (a tonic name). */
export function transposeToFirst(text: string, target: string): string {
  const pc0 = firstRootPc(text);
  const t = NPC[target];
  if (pc0 === null || t === undefined) return text;
  return transposeText(text, (((t - pc0) % 12) + 12) % 12);
}

/** Shift a tonic by n semitones, keeping sharp/flat preference of the current name. */
export function shiftTonic(tonic: string, n: number): string {
  return transName(tonic, n, tonic.includes('#'));
}
