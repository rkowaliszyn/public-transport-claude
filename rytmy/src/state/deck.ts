// The "deck" is what is on the Graj screen: key, mode, progression, strum and tempo.
import type { DegreesJson, Entry } from '../data/types';
import { PRESETS, strumFromString, strumToString, type Strum } from '../lib/strums';
import { collapseNames, parseChord, plToMode, resolveBars, MODES, type BarChords, type BarDegrees, type ModeId } from '../lib/theory';

export interface Deck {
  key: string;
  mode: ModeId;
  bars: BarDegrees[];
  /** Free-form chords (from a block or an old entry). When set it replaces `bars` for display and play. */
  custom: { label: string; bars: string[][] } | null;
  strum: Strum;
  bpm: number;
}

export function resolveDeck(d: Deck): BarChords[] {
  if (!d.custom) return resolveBars(d.key, d.mode, d.bars);
  return d.custom.bars.map((names) => ({
    chords: names.map((name) => ({ name, pc: parseChord(name)?.pc ?? 0 })),
  }));
}

/** Identity of a set for the history: tempo is not part of it. */
export function signature(d: Deck): string {
  return JSON.stringify([d.custom ? d.custom.bars : [d.key, d.mode, d.bars], strumToString(d.strum.cells)]);
}

export function localDate(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function entryFromDeck(d: Deck, id: string, now = new Date()): Entry {
  const bars = resolveDeck(d);
  return {
    id,
    date: localDate(now),
    key: d.custom ? '' : d.key,
    mode: d.custom ? '' : MODES[d.mode].pl,
    degrees: d.custom ? [] : d.bars.map((b): number | number[] => (b.length === 1 ? b[0] : b.slice())),
    chords: bars.map((b) => collapseNames(b.chords.map((c) => c.name)).join(' ')),
    strum: strumToString(d.strum.cells),
    strumName: d.strum.name,
    bpm: d.bpm,
    rating: 0,
    starred: false,
    hasNote: false,
    conclusion: '',
    updatedAt: now.toISOString(),
    deleted: false,
  };
}

export function deckFromEntry(e: Entry, custom: Strum[], fallbackBpm = 100): Deck {
  const strum = strumFromString(e.strum, custom) ?? { ...PRESETS[0] };
  if (e.strumName && strum.id === 'adhoc') strum.name = e.strumName;
  const mode = plToMode(e.mode);
  const bpm = e.bpm || fallbackBpm;
  if (mode && e.key && e.degrees.length) {
    const bars = e.degrees.map((d: DegreesJson[number]) => (Array.isArray(d) ? d.slice() : [d]));
    return { key: e.key, mode, bars, custom: null, strum, bpm };
  }
  return { key: 'C', mode: 'ionian', bars: [[1]], custom: { label: 'Z zapisu', bars: e.chords.map((c) => c.split(/\s+/).filter(Boolean)) }, strum, bpm };
}

/** One-line summary: "A eolska · Am F Dm Am · Dół, dół, góra · 100 BPM". */
export function summarize(e: Entry): string {
  const head = e.key ? `${e.key} ${e.mode}` : 'Własne akordy';
  return `${head} · ${e.chords.join(' | ')} · ${e.strumName || e.strum} · ${e.bpm} BPM`;
}
