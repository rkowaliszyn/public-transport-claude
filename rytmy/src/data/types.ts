// Data model. Matches the schema in docs/SPEC.md ("Schemat wpisu").

/** degrees[i] is a number for a one-chord bar, or an array of numbers for a bar split between chords. */
export type DegreesJson = (number | number[])[];

export interface Entry {
  id: string; // ULID
  date: string; // YYYY-MM-DD
  key: string; // "A" (empty for entries made from free-form blocks)
  mode: string; // Polish mode name, e.g. "eolska" (empty for blocks)
  degrees: DegreesJson;
  /** One string per bar; a split bar lists its chords separated by a space ("F C"). */
  chords: string[];
  strum: string; // "D-du-udu"
  strumName?: string;
  bpm: number;
  rating: -1 | 0 | 1;
  starred: boolean;
  hasNote: boolean;
  conclusion: string;
  updatedAt: string; // ISO timestamp, decides conflicts
  deleted: boolean;
}

export interface BlockRec {
  id: string;
  name: string;
  rep: number;
  text: string;
  updatedAt: string;
  deleted: boolean;
}

export interface StrumRec {
  id: string;
  name: string;
  strum: string; // 8 or 16 chars
  pm: boolean;
  updatedAt: string;
  deleted: boolean;
}

export interface Note {
  text: string;
}

export interface Stamped {
  id: string;
  updatedAt: string;
}
