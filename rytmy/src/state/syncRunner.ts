// Background sync: batches changes so we do not create hundreds of commits. Triggers: a few seconds after a save,
// when the app is hidden, when it comes back, when the network returns, every few minutes, and on start.
import { GitHubApi } from '../data/github';
import { mergeById } from '../data/merge';
import { syncOnce, type SyncData } from '../data/sync';
import { log } from '../lib/log';
import { LS_TOKEN, onDataChange, useStore } from './store';

const INTERVAL_MS = 3 * 60 * 1000;
const SAVE_DELAY_MS = 4000;
const MIN_GAP_MS = 20 * 1000;

let running = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let due = Infinity;
let lastRun = 0;

export const getToken = () => {
  try {
    return localStorage.getItem(LS_TOKEN) || '';
  } catch {
    return '';
  }
};
export function setToken(t: string) {
  try {
    if (t) localStorage.setItem(LS_TOKEN, t.trim());
    else localStorage.removeItem(LS_TOKEN);
  } catch {
    /* ignore */
  }
}

const snapshot = (): SyncData => {
  const s = useStore.getState();
  return { history: s.history, saved: s.saved, blocks: s.blocks, strums: s.strums, notes: s.notes };
};

export async function runSync(reason = 'ręcznie'): Promise<void> {
  const st = useStore.getState();
  const token = getToken();
  if (!token) return st.setSyncStatus({ state: 'off', message: 'Synchronizacja wyłączona (brak tokenu).' });
  if (!st.ready) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return st.setSyncStatus({ state: 'pending', message: 'Offline: zmiany poczekają na sieć.', at: st.sync.at });
  if (running) {
    again = true;
    return;
  }
  running = true;
  lastRun = Date.now();
  st.setSyncStatus({ state: 'syncing', message: 'Synchronizuję…', at: st.sync.at });
  const before = snapshot();
  try {
    const { settings } = st;
    const api = new GitHubApi({ token, repo: settings.repo, branch: settings.branch, dir: settings.dir });
    const res = await syncOnce(api, { data: before, meta: st.syncMeta });
    // The user may have edited things while the request was running: merge by updatedAt instead of overwriting.
    const cur = snapshot();
    const notes = { ...res.data.notes };
    for (const [id, n] of Object.entries(cur.notes)) if (before.notes[id]?.text !== n.text) notes[id] = n;
    useStore.getState().applySync(
      {
        history: mergeById(cur.history, res.data.history),
        saved: mergeById(cur.saved, res.data.saved),
        blocks: mergeById(cur.blocks, res.data.blocks),
        strums: mergeById(cur.strums, res.data.strums),
        notes,
      },
      res.meta,
    );
    const at = res.meta.lastSyncAt;
    useStore.getState().setSyncStatus({ state: 'idle', message: 'Zsynchronizowano.', at });
    log('sync ok', reason, `zapisano ${res.pushed}, pobrano ${res.pulled}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Nieznany błąd';
    const net = (e as { kind?: string }).kind === 'network';
    useStore.getState().setSyncStatus({ state: net ? 'pending' : 'error', message: net ? 'Brak sieci: zmiany poczekają.' : msg, at: useStore.getState().sync.at });
    log('sync błąd', reason, msg);
  } finally {
    running = false;
    if (again) {
      again = false;
      schedule(SAVE_DELAY_MS);
    }
  }
}

/** Keep the earliest pending deadline, so a later low-priority change never postpones an urgent save. */
function schedule(ms: number) {
  const at = Date.now() + ms;
  if (at >= due) return;
  clearTimeout(timer);
  due = at;
  timer = setTimeout(() => {
    due = Infinity;
    void runSync('wsad');
  }, ms);
}

export function startSyncRunner(): void {
  onDataChange((urgent) => {
    if (!getToken()) return;
    useStore.getState().setSyncStatus({ state: 'pending', message: 'Zmiany czekają na wysłanie.', at: useStore.getState().sync.at });
    schedule(urgent ? SAVE_DELAY_MS : INTERVAL_MS);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void runSync('wyjście z aplikacji');
    else if (Date.now() - lastRun > MIN_GAP_MS) void runSync('powrót do aplikacji');
  });
  window.addEventListener('online', () => void runSync('sieć wróciła'));
  window.addEventListener('pagehide', () => void runSync('zamknięcie'));
  setInterval(() => {
    if (document.visibilityState === 'visible') void runSync('cyklicznie');
  }, INTERVAL_MS);
  if (getToken()) void runSync('start');
  else useStore.getState().setSyncStatus({ state: 'off', message: 'Synchronizacja wyłączona (brak tokenu).' });
}
