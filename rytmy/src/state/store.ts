import { create } from 'zustand';
import { dbGet, dbSet, requestPersistence } from '../data/db';
import type { BlockRec, Entry, Note, StrumRec } from '../data/types';
import { emptyMeta, type SyncMeta } from '../data/sync';
import { log } from '../lib/log';
import type { ClickSound } from '../lib/metronome';
import { PRESETS, parseStrumText, strumToString, type Strum } from '../lib/strums';
import { MODE_IDS, TONICS, parseBlock, pick, rollProgression, shiftTonic, type BarDegrees, type ModeId, type ProgOpts } from '../lib/theory';
import { ulid } from '../lib/ulid';
import { deckFromEntry, entryFromDeck, signature, type Deck } from './deck';

export interface Settings {
  theme: 'dark' | 'light';
  modes: Record<ModeId, boolean>;
  sound: ClickSound;
  volume: number; // 0..1
  autoFull: boolean; // enter the full-screen playing mode on play
  savePanel: boolean; // show the rating/note panel after stop
  repo: string;
  branch: string;
  dir: string;
}
export interface Locks {
  key: boolean;
  prog: boolean;
  strum: boolean;
}
export type SyncState = 'off' | 'idle' | 'syncing' | 'pending' | 'error';
export interface SyncStatus {
  state: SyncState;
  message: string;
  at?: string;
}
export type Tab = 'play' | 'history' | 'base';

export const DEFAULT_REPO = import.meta.env.VITE_DATA_REPO || 'rkowaliszyn/public-transport-claude';
export const DEFAULT_DIR = import.meta.env.VITE_DATA_DIR ?? 'rytmy/data';

const defaultSettings = (): Settings => ({
  theme: 'dark',
  modes: { ionian: true, dorian: true, phrygian: true, lydian: true, mixolydian: true, aeolian: true, locrian: false },
  sound: 'wood',
  volume: 0.6,
  autoFull: false,
  savePanel: true,
  repo: DEFAULT_REPO,
  branch: 'main',
  dir: DEFAULT_DIR,
});

const LS_SETTINGS = 'rytmy.settings';
const LS_PLAY = 'rytmy.play';
export const LS_TOKEN = 'rytmy.token';

function lsGet<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...(JSON.parse(v) as object) } : fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode / quota */
  }
}

export const strumFromRec = (r: StrumRec): Strum => ({ id: r.id, name: r.name, cells: (parseStrumText(r.strum) ?? PRESETS[0].cells).slice(), pm: r.pm });

interface PlayPersist {
  deck: Deck;
  locks: Locks;
  progOpts: ProgOpts;
  clickOn: boolean;
}
const initialDeck = (): Deck => ({
  key: 'A',
  mode: 'aeolian',
  bars: [[1], [6], [4], [1]],
  custom: null,
  strum: { ...PRESETS[1] },
  bpm: 100,
});
const defaultPlay = (): PlayPersist => ({ deck: initialDeck(), locks: { key: false, prog: false, strum: false }, progOpts: { uniq: 0, len: 4 }, clickOn: true });

export interface Store {
  ready: boolean;
  tab: Tab;
  settings: Settings;
  deck: Deck;
  locks: Locks;
  progOpts: ProgOpts;
  clickOn: boolean;
  playing: boolean;
  fullscreen: boolean;
  saveOpen: boolean;
  toast: string | null;

  history: Entry[];
  saved: Entry[];
  blocks: BlockRec[];
  strums: StrumRec[];
  notes: Record<string, Note>;
  syncMeta: SyncMeta;
  sync: SyncStatus;

  currentSig: string | null;
  currentId: string | null;

  // navigation / ui
  setTab: (t: Tab) => void;
  showToast: (m: string, ms?: number) => void;
  setSettings: (p: Partial<Settings>) => void;
  setFullscreen: (b: boolean) => void;
  setSaveOpen: (b: boolean) => void;
  setPlaying: (b: boolean) => void;

  // deck
  roll: () => void;
  setLock: (k: keyof Locks, v: boolean) => void;
  setTonic: (t: string) => void;
  shiftTonic: (n: number) => void;
  setMode: (m: ModeId) => void;
  setProgOpts: (p: Partial<ProgOpts>) => void;
  setChord: (bar: number, idx: number, degree: number) => void;
  setSplit: (bar: number, n: 1 | 2 | 4) => void;
  dupBar: (bar: number) => void;
  removeBar: (bar: number) => void;
  setStrum: (s: Strum) => void;
  setBpm: (v: number) => void;
  setClickOn: (b: boolean) => void;
  loadEntry: (e: Entry) => void;
  practiceBlock: (id: string | 'all') => boolean;
  clearCustom: () => void;

  // history / base
  ensureHistory: () => string;
  syncHistoryBpm: () => void;
  rateEntry: (id: string, r: 1 | -1) => void;
  saveEntry: (id: string, note?: string) => void;
  setStar: (id: string, on: boolean) => void;
  patchEntry: (id: string, p: Partial<Pick<Entry, 'rating' | 'conclusion'>>) => void;
  setNote: (id: string, text: string) => void;
  deleteEntry: (id: string) => void;

  addBlock: (init?: Partial<BlockRec>) => string;
  updateBlock: (id: string, p: Partial<Pick<BlockRec, 'name' | 'rep' | 'text'>>) => void;
  deleteBlock: (id: string) => void;
  addStrum: (from?: Strum) => string;
  updateStrum: (id: string, p: Partial<Pick<StrumRec, 'name' | 'strum' | 'pm'>>) => void;
  deleteStrum: (id: string) => void;

  // sync plumbing
  applySync: (data: { history: Entry[]; saved: Entry[]; blocks: BlockRec[]; strums: StrumRec[]; notes: Record<string, Note> }, meta: SyncMeta) => void;
  setSyncStatus: (s: SyncStatus) => void;
}

type DataKey = 'history' | 'saved' | 'blocks' | 'strums' | 'notes' | 'syncMeta';
const DB_KEYS: Record<DataKey, string> = { history: 'history', saved: 'saved', blocks: 'blocks', strums: 'strums', notes: 'notes', syncMeta: 'syncmeta' };

type DataListener = (urgent: boolean) => void;
const dataListeners = new Set<DataListener>();
export const onDataChange = (l: DataListener) => {
  dataListeners.add(l);
  return () => dataListeners.delete(l);
};

const nowIso = () => new Date().toISOString();
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const live = <T extends { deleted: boolean }>(a: T[]) => a.filter((x) => !x.deleted);

export const allStrums = (strums: StrumRec[]): Strum[] => [...PRESETS, ...live(strums).map(strumFromRec)];

export function rollDeck(deck: Deck, locks: Locks, settings: Settings, progOpts: ProgOpts, strums: Strum[]): Deck {
  const d: Deck = { ...deck };
  if (!locks.key) {
    d.key = pick(TONICS);
    const on = MODE_IDS.filter((m) => settings.modes[m]);
    d.mode = pick(on.length ? on : (['ionian'] as ModeId[]));
  }
  if (!locks.prog) {
    d.bars = rollProgression(d.mode, progOpts);
    d.custom = null;
  }
  if (!locks.strum) {
    const pool = strums.length > 1 ? strums.filter((s) => strumToString(s.cells) !== strumToString(deck.strum.cells)) : strums;
    d.strum = { ...pick(pool) };
  }
  return d;
}

export const useStore = create<Store>()((set, get) => {
  const persistPlay = () => {
    const { deck, locks, progOpts, clickOn } = get();
    lsSet(LS_PLAY, { deck, locks, progOpts, clickOn } satisfies PlayPersist);
  };
  const commit = (partial: Partial<Store>, keys: DataKey[] = [], urgent = false) => {
    set(partial as Store);
    for (const k of keys) dbSet(DB_KEYS[k], get()[k]);
    if (keys.some((k) => k !== 'syncMeta')) dataListeners.forEach((l) => l(urgent));
  };
  const setDeck = (p: Partial<Store> & { deck?: Deck }) => {
    set(p as Store);
    persistPlay();
  };

  /** Apply a patch to an entry in both stores; optionally create the saved copy. */
  const patchBoth = (id: string, patch: Partial<Entry>, ensureSaved = false) => {
    const t = nowIso();
    const s = get();
    const h = s.history.find((e) => e.id === id);
    const sv = s.saved.find((e) => e.id === id);
    const base = sv ?? h;
    if (!base) return;
    const apply = (a: Entry[]) => a.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: t } : e));
    let history = h ? apply(s.history) : s.history;
    let saved = sv ? apply(s.saved) : s.saved;
    if (!sv && ensureSaved) saved = [...saved, { ...base, ...patch, starred: true, updatedAt: t }];
    if (!h && sv) history = s.history; // saved-only entries are not copied back into history
    commit({ history, saved }, ['history', 'saved'], 'starred' in patch || 'rating' in patch);
  };

  return {
    ready: false,
    tab: 'play',
    settings: defaultSettings(),
    ...defaultPlay(),
    playing: false,
    fullscreen: false,
    saveOpen: false,
    toast: null,
    history: [],
    saved: [],
    blocks: [],
    strums: [],
    notes: {},
    syncMeta: emptyMeta(),
    sync: { state: 'off', message: 'Synchronizacja wyłączona (brak tokenu).' },
    currentSig: null,
    currentId: null,

    setTab: (tab) => set({ tab }),
    showToast: (m, ms = 2600) => {
      set({ toast: m });
      setTimeout(() => get().toast === m && set({ toast: null }), ms);
    },
    setSettings: (p) => {
      const settings = { ...get().settings, ...p };
      set({ settings });
      lsSet(LS_SETTINGS, settings);
      document.documentElement.dataset.theme = settings.theme;
    },
    setFullscreen: (fullscreen) => set({ fullscreen }),
    setSaveOpen: (saveOpen) => set({ saveOpen }),
    setPlaying: (playing) => set({ playing }),

    roll: () => {
      const s = get();
      setDeck({ deck: rollDeck(s.deck, s.locks, s.settings, s.progOpts, allStrums(s.strums)) });
    },
    setLock: (k, v) => setDeck({ locks: { ...get().locks, [k]: v } }),
    setTonic: (t) => setDeck({ deck: { ...get().deck, key: t } }),
    shiftTonic: (n) => setDeck({ deck: { ...get().deck, key: shiftTonic(get().deck.key, n) } }),
    setMode: (m) => {
      const s = get();
      const d: Deck = { ...s.deck, mode: m };
      if (!s.locks.prog) {
        d.bars = rollProgression(m, s.progOpts);
        d.custom = null;
      }
      setDeck({ deck: d });
    },
    setProgOpts: (p) => {
      const s = get();
      const progOpts = { ...s.progOpts, ...p };
      // an explicit change of the panel draws a new progression, even when it is locked
      setDeck({ progOpts, deck: { ...s.deck, bars: rollProgression(s.deck.mode, progOpts), custom: null } });
    },
    setChord: (bar, idx, degree) => {
      const s = get();
      if (s.deck.custom) return get().showToast('Takty z bloku edytujesz w Bazie.');
      const bars = s.deck.bars.map((b, i) => (i === bar ? b.map((x, j) => (j === idx ? degree : x)) : b));
      setDeck({ deck: { ...s.deck, bars }, locks: { ...s.locks, prog: true } });
    },
    setSplit: (bar, n) => {
      const s = get();
      if (s.deck.custom) return;
      const bars = s.deck.bars.map((b, i) => (i === bar ? Array.from({ length: n }, (_, k) => b[Math.min(b.length - 1, Math.floor((k * b.length) / n))]) : b));
      setDeck({ deck: { ...s.deck, bars }, locks: { ...s.locks, prog: true } });
    },
    dupBar: (bar) => {
      const s = get();
      if (s.deck.custom || s.deck.bars.length >= 16) return;
      const bars: BarDegrees[] = s.deck.bars.flatMap((b, i) => (i === bar ? [b, b.slice()] : [b]));
      setDeck({ deck: { ...s.deck, bars }, locks: { ...s.locks, prog: true } });
    },
    removeBar: (bar) => {
      const s = get();
      if (s.deck.custom || s.deck.bars.length <= 1) return;
      setDeck({ deck: { ...s.deck, bars: s.deck.bars.filter((_, i) => i !== bar) }, locks: { ...s.locks, prog: true } });
    },
    setStrum: (strum) => setDeck({ deck: { ...get().deck, strum: { ...strum } } }),
    setBpm: (v) => setDeck({ deck: { ...get().deck, bpm: clamp(Math.round(v) || 100, 30, 300) } }),
    setClickOn: (clickOn) => setDeck({ clickOn }),

    loadEntry: (e) => {
      const s = get();
      setDeck({ deck: deckFromEntry(e, allStrums(s.strums).filter((x) => !x.builtin), s.deck.bpm), tab: 'play' } as Partial<Store> & { deck: Deck });
    },
    practiceBlock: (id) => {
      const s = get();
      const blocks = id === 'all' ? live(s.blocks) : live(s.blocks).filter((b) => b.id === id);
      const bars: string[][] = [];
      for (const b of blocks) {
        const pb = parseBlock(b.text).bars.filter((x) => x.ok);
        for (let r = 0; r < Math.max(1, b.rep | 0); r++) pb.forEach((x) => bars.push(x.chords.map((c) => c.name)));
      }
      if (!bars.length) {
        get().showToast('W tym bloku nie ma poprawnego taktu do zagrania.');
        return false;
      }
      const label = id === 'all' ? 'Wszystkie bloki' : blocks[0].name;
      setDeck({ deck: { ...s.deck, custom: { label, bars } }, locks: { ...s.locks, prog: true }, tab: 'play' } as Partial<Store> & { deck: Deck });
      return true;
    },

    clearCustom: () => setDeck({ deck: { ...get().deck, custom: null }, locks: { ...get().locks, prog: false } }),

    ensureHistory: () => {
      const s = get();
      const sig = signature(s.deck);
      const existing = s.currentId ? s.history.find((e) => e.id === s.currentId && !e.deleted) : undefined;
      if (existing && s.currentSig === sig) return existing.id;
      const e = entryFromDeck(s.deck, ulid());
      set({ currentSig: sig, currentId: e.id });
      commit({ history: [...s.history, e] }, ['history']);
      log('historia: nowy zestaw', e.chords.join(' | '));
      return e.id;
    },
    syncHistoryBpm: () => {
      const s = get();
      const e = s.currentId ? s.history.find((x) => x.id === s.currentId) : undefined;
      if (e && e.bpm !== s.deck.bpm) patchBoth(e.id, { bpm: s.deck.bpm });
    },
    rateEntry: (id, r) => {
      if (r === 1) patchBoth(id, { rating: 1, starred: true }, true);
      else {
        const s = get();
        const t = nowIso();
        const saved = s.saved.map((e) => (e.id === id ? { ...e, deleted: true, starred: false, updatedAt: t } : e));
        commit({ saved }, ['saved'], true);
        patchBoth(id, { rating: -1, starred: false });
      }
    },
    saveEntry: (id, note) => {
      patchBoth(id, { starred: true }, true);
      if (note !== undefined) get().setNote(id, note);
    },
    setStar: (id, on) => {
      const s = get();
      if (on) return patchBoth(id, { starred: true }, true);
      const t = nowIso();
      commit({ saved: s.saved.map((e) => (e.id === id ? { ...e, deleted: true, starred: false, updatedAt: t } : e)) }, ['saved'], true);
      patchBoth(id, { starred: false });
    },
    patchEntry: (id, p) => patchBoth(id, p),
    setNote: (id, text) => {
      const s = get();
      const has = text.trim().length > 0;
      const notes = { ...s.notes };
      if (has) notes[id] = { text };
      else delete notes[id];
      commit({ notes }, ['notes']);
      patchBoth(id, { hasNote: has });
    },
    deleteEntry: (id) => {
      const s = get();
      const t = nowIso();
      const mark = (a: Entry[]) => a.map((e) => (e.id === id ? { ...e, deleted: true, starred: false, hasNote: false, updatedAt: t } : e));
      const notes = { ...s.notes };
      delete notes[id];
      commit({ history: mark(s.history), saved: mark(s.saved), notes }, ['history', 'saved', 'notes'], true);
    },

    addBlock: (init) => {
      const b: BlockRec = { id: ulid(), name: `Blok ${live(get().blocks).length + 1}`, rep: 1, text: '', updatedAt: nowIso(), deleted: false, ...init };
      commit({ blocks: [...get().blocks, b] }, ['blocks']);
      return b.id;
    },
    updateBlock: (id, p) => commit({ blocks: get().blocks.map((b) => (b.id === id ? { ...b, ...p, updatedAt: nowIso() } : b)) }, ['blocks']),
    deleteBlock: (id) => commit({ blocks: get().blocks.map((b) => (b.id === id ? { ...b, deleted: true, updatedAt: nowIso() } : b)) }, ['blocks'], true),
    addStrum: (from) => {
      const base = from ?? PRESETS[1];
      const r: StrumRec = { id: ulid(), name: from ? `Kopia: ${from.name}` : `Moje bicie ${live(get().strums).length + 1}`, strum: strumToString(base.cells), pm: base.pm, updatedAt: nowIso(), deleted: false };
      commit({ strums: [...get().strums, r] }, ['strums']);
      return r.id;
    },
    updateStrum: (id, p) => {
      commit({ strums: get().strums.map((r) => (r.id === id ? { ...r, ...p, updatedAt: nowIso() } : r)) }, ['strums']);
      const s = get();
      const r = s.strums.find((x) => x.id === id);
      if (r && s.deck.strum.id === id) setDeck({ deck: { ...s.deck, strum: strumFromRec(r) } });
    },
    deleteStrum: (id) => commit({ strums: get().strums.map((r) => (r.id === id ? { ...r, deleted: true, updatedAt: nowIso() } : r)) }, ['strums'], true),

    applySync: (data, meta) => {
      // Applying a sync result must not itself request another sync, so this bypasses `commit`.
      set({ ...data, syncMeta: meta });
      for (const k of ['history', 'saved', 'blocks', 'strums', 'notes', 'syncMeta'] as DataKey[]) dbSet(DB_KEYS[k], get()[k]);
    },
    setSyncStatus: (sync) => set({ sync }),
  };
});

/** Load persisted state. Call once before first render. */
export async function initStore(): Promise<void> {
  const settings = lsGet<Settings>(LS_SETTINGS, defaultSettings());
  settings.modes = { ...defaultSettings().modes, ...settings.modes };
  const play = lsGet<PlayPersist>(LS_PLAY, defaultPlay());
  const [history, saved, blocks, strums, notes, syncMeta] = await Promise.all([
    dbGet<Entry[]>('history', []),
    dbGet<Entry[]>('saved', []),
    dbGet<BlockRec[]>('blocks', []),
    dbGet<StrumRec[]>('strums', []),
    dbGet<Record<string, Note>>('notes', {}),
    dbGet<SyncMeta>('syncmeta', emptyMeta()),
  ]);
  document.documentElement.dataset.theme = settings.theme;
  useStore.setState({ settings, ...play, history, saved, blocks, strums, notes, syncMeta, ready: true });
  void requestPersistence().then((ok) => log('storage.persist:', ok));
}
