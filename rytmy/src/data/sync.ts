// Sync engine: merges local data with JSON files in a GitHub repo and writes the merged result back.
// Pure with respect to storage: the caller passes the state in and persists the returned state.
import type { Api } from './github';
import { ApiError } from './github';
import { historyPath, mdToNote, monthOf, noteToMd, parseList, serialize } from './merge';
import type { BlockRec, Entry, Note, Stamped, StrumRec } from './types';

export interface SyncData {
  history: Entry[];
  saved: Entry[];
  blocks: BlockRec[];
  strums: StrumRec[];
  notes: Record<string, Note>;
}

export interface FileCache {
  sha?: string;
  text: string; // last known remote content
  etag?: string;
}

export interface SyncMeta {
  files: Record<string, FileCache>;
  /** sha of notes/<id>.md on the remote */
  noteSha: Record<string, string>;
  /** entry.updatedAt for which the note content is known to match the remote */
  noteSynced: Record<string, string>;
  lastSyncAt?: string;
}

export const emptyMeta = (): SyncMeta => ({ files: {}, noteSha: {}, noteSynced: {} });
export const emptyData = (): SyncData => ({ history: [], saved: [], blocks: [], strums: [], notes: {} });

export interface SyncResult {
  data: SyncData;
  meta: SyncMeta;
  pushed: number;
  pulled: number;
}

const MAX_TRIES = 4;

/** Merge keeping track of which winning items came from the remote. */
function mergeTracked<T extends Stamped>(local: readonly T[], remote: readonly T[], fromRemote: Set<string>): T[] {
  const map = new Map<string, T>();
  for (const r of remote) map.set(r.id, r);
  const out = new Map<string, T>();
  for (const [id, r] of map) out.set(id, r);
  for (const l of local) {
    const r = map.get(l.id);
    if (!r || l.updatedAt >= r.updatedAt) out.set(l.id, l);
  }
  for (const [id, v] of out) if (map.get(id) === v) fromRemote.add(`${id}@${v.updatedAt}`);
  return [...out.values()];
}

export async function syncOnce(api: Api, input: { data: SyncData; meta: SyncMeta }, now: () => string = () => new Date().toISOString()): Promise<SyncResult> {
  const data: SyncData = {
    history: [...input.data.history],
    saved: [...input.data.saved],
    blocks: [...input.data.blocks],
    strums: [...input.data.strums],
    notes: { ...input.data.notes },
  };
  const meta: SyncMeta = {
    files: { ...input.meta.files },
    noteSha: { ...input.meta.noteSha },
    noteSynced: { ...input.meta.noteSynced },
  };
  let pushed = 0;
  let pulled = 0;
  const fromRemote = new Set<string>();

  async function reconcile<T extends Stamped>(path: string, getLocal: () => T[], setLocal: (v: T[]) => void) {
    for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
      const cached = meta.files[path];
      const res = await api.get(path, attempt === 0 ? cached?.etag : undefined);
      let remoteText = '';
      let sha: string | undefined;
      if (res === 'notmodified') {
        remoteText = cached?.text ?? '';
        sha = cached?.sha;
      } else if (res) {
        remoteText = res.text;
        sha = res.sha;
        meta.files[path] = { sha: res.sha, text: res.text, etag: res.etag };
      } else {
        delete meta.files[path];
      }
      const remoteArr = remoteText ? parseList<T>(remoteText) : [];
      const merged = mergeTracked(getLocal(), remoteArr, fromRemote);
      const before = getLocal();
      if (merged.length !== before.length || merged.some((m) => before.find((b) => b.id === m.id) !== m)) pulled++;
      setLocal(merged);
      if (!merged.length && !res) return;
      const text = serialize(merged);
      if (res && serialize(remoteArr) === text) return;
      try {
        const out = await api.put(path, text, sha, `rytmy: ${path}`);
        meta.files[path] = { sha: out.sha, text };
        pushed++;
        return;
      } catch (e) {
        if (e instanceof ApiError && e.kind === 'conflict' && attempt < MAX_TRIES - 1) continue;
        throw e;
      }
    }
  }

  // 1. entries, blocks, strums
  const remoteMonths = (await api.list('history'))
    .map((n) => /^(\d{4}-\d{2})\.json$/.exec(n)?.[1])
    .filter((m): m is string => !!m);
  const months = [...new Set([...remoteMonths, ...data.history.map(monthOf)])].sort();

  await reconcile<Entry>('saved.json', () => data.saved, (v) => (data.saved = v));
  await reconcile<BlockRec>('blocks.json', () => data.blocks, (v) => (data.blocks = v));
  await reconcile<StrumRec>('strums.json', () => data.strums, (v) => (data.strums = v));
  for (const month of months) {
    await reconcile<Entry>(
      historyPath(month),
      () => data.history.filter((e) => monthOf(e) === month),
      (v) => {
        data.history = data.history.filter((e) => monthOf(e) !== month).concat(v);
      },
    );
  }

  // 2. notes follow the winning entry
  const fresh = new Map<string, Entry>();
  for (const e of [...data.history, ...data.saved]) {
    const cur = fresh.get(e.id);
    if (!cur || e.updatedAt > cur.updatedAt) fresh.set(e.id, e);
  }
  const notePath = (id: string) => `notes/${id}.md`;
  for (const e of fresh.values()) {
    const id = e.id;
    const known = id in meta.noteSynced;
    if (e.deleted || !e.hasNote) {
      if (known) {
        let sha = meta.noteSha[id];
        if (!sha) {
          const r = await api.get(notePath(id));
          sha = r && r !== 'notmodified' ? r.sha : '';
        }
        if (sha) await api.del(notePath(id), sha, `rytmy: usunięto notatkę ${id}`);
        delete meta.noteSha[id];
        delete meta.noteSynced[id];
        pushed++;
      }
      if (e.deleted) delete data.notes[id];
      continue;
    }
    if (meta.noteSynced[id] === e.updatedAt) continue;
    if (fromRemote.has(`${id}@${e.updatedAt}`)) {
      const r = await api.get(notePath(id));
      if (r && r !== 'notmodified') {
        data.notes[id] = { text: mdToNote(r.text) };
        meta.noteSha[id] = r.sha;
        meta.noteSynced[id] = e.updatedAt;
        pulled++;
      }
      continue;
    }
    const note = data.notes[id];
    if (!note) continue;
    const md = noteToMd(e, note.text);
    let out: { sha: string };
    try {
      out = await api.put(notePath(id), md, meta.noteSha[id], `rytmy: notatka ${id}`);
    } catch (err) {
      if (!(err instanceof ApiError && err.kind === 'conflict')) throw err;
      const r = await api.get(notePath(id));
      out = await api.put(notePath(id), md, r && r !== 'notmodified' ? r.sha : undefined, `rytmy: notatka ${id}`);
    }
    meta.noteSha[id] = out.sha;
    meta.noteSynced[id] = e.updatedAt;
    pushed++;
  }

  meta.lastSyncAt = now();
  return { data, meta, pushed, pulled };
}
