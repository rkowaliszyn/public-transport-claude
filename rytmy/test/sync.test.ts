import { describe, expect, it } from 'vitest';
import { ApiError, fromBase64, toBase64, type Api, type GetResult } from '../src/data/github';
import { mdToNote, mergeById, noteToMd, serialize } from '../src/data/merge';
import { emptyData, emptyMeta, syncOnce, type SyncData } from '../src/data/sync';
import type { Entry } from '../src/data/types';
import { ulid } from '../src/lib/ulid';

/** In-memory GitHub: files with sha, optimistic-concurrency on PUT (409 when sha is stale). */
class FakeGitHub implements Api {
  files = new Map<string, { text: string; sha: string }>();
  n = 0;
  puts = 0;
  getCalls = 0;
  failNextPutWithConflict = 0;
  private sha() { return 'sha' + ++this.n; }
  async list(dir: string) {
    return [...this.files.keys()].filter((k) => k.startsWith(dir + '/')).map((k) => k.slice(dir.length + 1));
  }
  async get(path: string, etag?: string): Promise<GetResult | 'notmodified' | null> {
    this.getCalls++;
    const f = this.files.get(path);
    if (!f) return null;
    if (etag && etag === f.sha) return 'notmodified';
    return { text: f.text, sha: f.sha, etag: f.sha };
  }
  async put(path: string, text: string, sha: string | undefined) {
    this.puts++;
    const f = this.files.get(path);
    if (this.failNextPutWithConflict > 0) {
      this.failNextPutWithConflict--;
      throw new ApiError('conflict', 409, 'conflict');
    }
    if (f && f.sha !== sha) throw new ApiError('conflict', 409, 'conflict');
    if (!f && sha) throw new ApiError('conflict', 409, 'conflict');
    const next = { text, sha: this.sha() };
    this.files.set(path, next);
    return { sha: next.sha };
  }
  async del(path: string, sha: string) {
    const f = this.files.get(path);
    if (f && f.sha !== sha) throw new ApiError('conflict', 409, 'conflict');
    this.files.delete(path);
  }
}

let clock = 0;
const ts = (n = ++clock) => new Date(Date.UTC(2026, 11, 19, 12, 0, n)).toISOString();
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: ulid(Date.now() + ++clock), date: '2026-12-19', key: 'A', mode: 'eolska', degrees: [1, 6, 4, 1], chords: ['Am', 'F', 'Dm', 'Am'],
  strum: 'D-du-udu', bpm: 100, rating: 1, starred: true, hasNote: false, conclusion: '', updatedAt: ts(), deleted: false, ...over,
});
const device = (data: Partial<SyncData> = {}) => ({ data: { ...emptyData(), ...data }, meta: emptyMeta() });

describe('helpers', () => {
  it('base64 round-trips unicode', () => {
    const s = 'Zażółć gęślą jaźń ♯ ↓';
    expect(fromBase64(toBase64(s))).toBe(s);
  });
  it('ulid is 26 chars and sortable by time', () => {
    const a = ulid(1000), b = ulid(2000);
    expect(a).toHaveLength(26);
    expect(a < b).toBe(true);
  });
  it('merge: newer wins, local wins ties, tombstones survive', () => {
    const a = entry({ id: 'X', updatedAt: ts(1), conclusion: 'old' });
    const b = entry({ id: 'X', updatedAt: ts(5), conclusion: 'new' });
    expect(mergeById([a], [b])[0].conclusion).toBe('new');
    expect(mergeById([b], [a])[0].conclusion).toBe('new');
    const tie = { ...b, conclusion: 'remote' };
    expect(mergeById([b], [tie])[0].conclusion).toBe('new');
    const dead = entry({ id: 'X', updatedAt: ts(9), deleted: true });
    expect(mergeById([b], [dead])[0].deleted).toBe(true);
  });
  it('note md has frontmatter and strips back to the body', () => {
    const e = entry();
    const md = noteToMd(e, 'brzmi smutno\nza wolne');
    expect(md).toContain('chords: Am | F | Dm | Am');
    expect(md.startsWith('---\n')).toBe(true);
    expect(mdToNote(md)).toBe('brzmi smutno\nza wolne');
  });
});

describe('sync', () => {
  it('first sync creates files; history is split by month', async () => {
    const gh = new FakeGitHub();
    const e1 = entry(), e2 = entry({ date: '2027-01-02' });
    const r = await syncOnce(gh, device({ history: [e1, e2], saved: [e1] }));
    expect([...gh.files.keys()].sort()).toEqual(['history/2026-12.json', 'history/2027-01.json', 'saved.json']);
    expect(JSON.parse(gh.files.get('saved.json')!.text)).toHaveLength(1);
    expect(r.pushed).toBe(3);
  });

  it('does not rewrite files when nothing changed', async () => {
    const gh = new FakeGitHub();
    const d = device({ saved: [entry()] });
    const r1 = await syncOnce(gh, d);
    const puts = gh.puts;
    const r2 = await syncOnce(gh, { data: r1.data, meta: r1.meta });
    expect(gh.puts).toBe(puts);
    expect(r2.pushed).toBe(0);
  });

  it('two devices converge, newer updatedAt wins, nothing is lost', async () => {
    const gh = new FakeGitHub();
    const shared = entry({ id: 'SHARED', updatedAt: ts(), conclusion: '' });
    const phone = await syncOnce(gh, device({ saved: [shared] }));
    const laptop = await syncOnce(gh, device());
    expect(laptop.data.saved.map((e) => e.id)).toEqual(['SHARED']);

    const onPhone = { ...phone.data, saved: [{ ...phone.data.saved[0], conclusion: 'z telefonu', updatedAt: ts() }, entry({ id: 'PHONE-ONLY' })] };
    const onLaptop = { ...laptop.data, saved: [{ ...laptop.data.saved[0], conclusion: 'z laptopa', updatedAt: ts() }, entry({ id: 'LAPTOP-ONLY' })] };
    const p2 = await syncOnce(gh, { data: onPhone, meta: phone.meta });
    const l2 = await syncOnce(gh, { data: onLaptop, meta: laptop.meta });
    const p3 = await syncOnce(gh, { data: p2.data, meta: p2.meta });
    expect(l2.data.saved.map((e) => e.id).sort()).toEqual(['LAPTOP-ONLY', 'PHONE-ONLY', 'SHARED']);
    expect(p3.data.saved.map((e) => e.id).sort()).toEqual(['LAPTOP-ONLY', 'PHONE-ONLY', 'SHARED']);
    expect(p3.data.saved.find((e) => e.id === 'SHARED')!.conclusion).toBe('z laptopa');
    expect(serialize(p3.data.saved)).toBe(serialize(l2.data.saved));
  });

  it('retries on 409 by refetching and merging', async () => {
    const gh = new FakeGitHub();
    const e1 = entry({ id: 'A1' });
    const first = await syncOnce(gh, device({ saved: [e1] }));
    // another device changes the file behind our back
    const other = entry({ id: 'B2' });
    gh.files.set('saved.json', { text: serialize([e1, other]), sha: 'external' });
    const mine = { ...first.data, saved: [...first.data.saved, entry({ id: 'C3' })] };
    const r = await syncOnce(gh, { data: mine, meta: first.meta });
    expect(r.data.saved.map((e) => e.id).sort()).toEqual(['A1', 'B2', 'C3']);
    expect(JSON.parse(gh.files.get('saved.json')!.text).map((e: Entry) => e.id).sort()).toEqual(['A1', 'B2', 'C3']);
  });

  it('gives up with a conflict error after repeated 409s', async () => {
    const gh = new FakeGitHub();
    gh.failNextPutWithConflict = 99;
    await expect(syncOnce(gh, device({ saved: [entry()] }))).rejects.toMatchObject({ kind: 'conflict' });
  });

  it('deletion is a tombstone that wins over an older copy', async () => {
    const gh = new FakeGitHub();
    const e = entry({ id: 'D1', updatedAt: ts() });
    const a = await syncOnce(gh, device({ saved: [e] }));
    const b = await syncOnce(gh, device());
    const gone = { ...a.data, saved: [{ ...a.data.saved[0], deleted: true, updatedAt: ts() }] };
    await syncOnce(gh, { data: gone, meta: a.meta });
    const b2 = await syncOnce(gh, { data: b.data, meta: b.meta });
    expect(b2.data.saved[0].deleted).toBe(true);
    expect(JSON.parse(gh.files.get('saved.json')!.text)[0].deleted).toBe(true);
  });

  it('notes travel as markdown and follow the winning entry', async () => {
    const gh = new FakeGitHub();
    const e = entry({ id: 'N1', hasNote: true });
    const a = await syncOnce(gh, device({ saved: [e], notes: { N1: { text: 'brzmi smutno' } } }));
    expect(gh.files.get('notes/N1.md')!.text).toContain('brzmi smutno');
    const b = await syncOnce(gh, device());
    expect(b.data.notes.N1.text).toBe('brzmi smutno');
    // edit on device b, a picks it up
    const edited = { ...b.data, saved: [{ ...b.data.saved[0], updatedAt: ts() }], notes: { N1: { text: 'dobry refren' } } };
    const b2 = await syncOnce(gh, { data: edited, meta: b.meta });
    const a2 = await syncOnce(gh, { data: a.data, meta: a.meta });
    expect(a2.data.notes.N1.text).toBe('dobry refren');
    expect(b2.pushed).toBeGreaterThan(0);
  });

  it('deleting an entry removes its note file', async () => {
    const gh = new FakeGitHub();
    const e = entry({ id: 'N2', hasNote: true });
    const a = await syncOnce(gh, device({ saved: [e], notes: { N2: { text: 'x' } } }));
    expect(gh.files.has('notes/N2.md')).toBe(true);
    const gone = { ...a.data, saved: [{ ...a.data.saved[0], deleted: true, hasNote: false, updatedAt: ts() }] };
    await syncOnce(gh, { data: gone, meta: a.meta });
    expect(gh.files.has('notes/N2.md')).toBe(false);
  });

  it('uses conditional requests: unchanged remote files are not re-downloaded', async () => {
    const gh = new FakeGitHub();
    const a = await syncOnce(gh, device({ saved: [entry()] }));
    const calls = gh.getCalls;
    await syncOnce(gh, { data: a.data, meta: a.meta });
    expect(gh.getCalls - calls).toBeLessThanOrEqual(3); // one conditional GET per file, no notes
  });
});
