import { useState } from 'react';
import { CLICK_SOUNDS, type ClickSound } from '../lib/metronome';
import { MODE_IDS, MODES } from '../lib/theory';
import { toTsv } from '../lib/export';
import { metronome } from '../state/player';
import { getToken, runSync, setToken } from '../state/syncRunner';
import { useStore } from '../state/store';
import { Sheet } from './Sheet';

declare const __APP_VERSION__: string;

function SyncSection() {
  const settings = useStore((s) => s.settings);
  const sync = useStore((s) => s.sync);
  const [token, setTok] = useState('');
  const [has, setHas] = useState(!!getToken());
  const st = useStore.getState();
  const when = sync.at ? new Date(sync.at).toLocaleString('pl-PL') : '';
  return (
    <>
      <h3>Synchronizacja z GitHubem</h3>
      <p className="hint" role="status">
        <span className={'sync-dot ' + sync.state} style={{ marginLeft: 0, marginRight: 8 }} />
        {sync.message}{when && sync.state === 'idle' ? ` (${when})` : ''}
      </p>
      <label className="label" htmlFor="repo">Repo (właściciel/nazwa)</label>
      <input id="repo" className="field mono" value={settings.repo} spellCheck={false} autoCapitalize="off" onChange={(e) => st.setSettings({ repo: e.target.value.trim() })} />
      <div className="filters" style={{ gridTemplateColumns: '1fr 2fr', marginTop: 8 }}>
        <div>
          <label className="label" htmlFor="branch">Gałąź</label>
          <input id="branch" className="field mono" value={settings.branch} spellCheck={false} autoCapitalize="off" onChange={(e) => st.setSettings({ branch: e.target.value.trim() })} />
        </div>
        <div>
          <label className="label" htmlFor="dir">Katalog z danymi</label>
          <input id="dir" className="field mono" value={settings.dir} spellCheck={false} autoCapitalize="off" onChange={(e) => st.setSettings({ dir: e.target.value.trim().replace(/^\/+|\/+$/g, '') })} />
        </div>
      </div>
      <label className="label" htmlFor="tok" style={{ display: 'block', marginTop: 10 }}>Token GitHub</label>
      <input id="tok" className="field mono" type="password" autoComplete="off" spellCheck={false} placeholder={has ? '•••••• zapisany na tym urządzeniu' : 'github_pat_…'} value={token} onChange={(e) => setTok(e.target.value)} />
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn primary" disabled={!token.trim()} onClick={() => { setToken(token); setTok(''); setHas(true); void runSync('nowy token'); }}>Zapisz token</button>
        <button type="button" className="btn" disabled={!has} onClick={() => void runSync('ręcznie')}>Synchronizuj teraz</button>
        <button type="button" className="btn danger" disabled={!has} onClick={() => { setToken(''); setHas(false); st.setSyncStatus({ state: 'off', message: 'Synchronizacja wyłączona (brak tokenu).' }); }}>Usuń token</button>
      </div>
      <p className="hint" style={{ marginTop: 8 }}>
        Fine-grained token ograniczony do jednego repo, z uprawnieniem Contents: read and write i terminem ważności. Trzymany tylko w localStorage tego urządzenia, wklejasz go raz na urządzenie. Dane są w publicznym repo: nie wpisuj w notatkach danych osobowych.
      </p>
    </>
  );
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const st = useStore.getState();
  const [msg, setMsg] = useState('');

  const copyTsv = async () => {
    const s = useStore.getState();
    try {
      await navigator.clipboard.writeText(toTsv(s.saved, s.notes));
      setMsg('Skopiowano TSV (kolumny: data, tonacja, progresja, akordy, bicie, tempo, charakter, ocena, wniosek).');
    } catch {
      setMsg('Przeglądarka nie pozwoliła skopiować.');
    }
  };
  const download = () => {
    const s = useStore.getState();
    const blob = new Blob([JSON.stringify({ history: s.history, saved: s.saved, blocks: s.blocks, strums: s.strums, notes: s.notes }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rytmy-kopia-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <Sheet title="Ustawienia" onClose={onClose} tall>
      <h3>Wygląd</h3>
      <div className="seg">
        <button type="button" aria-pressed={settings.theme === 'dark'} onClick={() => st.setSettings({ theme: 'dark' })}>Ciemny</button>
        <button type="button" aria-pressed={settings.theme === 'light'} onClick={() => st.setSettings({ theme: 'light' })}>Jasny</button>
      </div>

      <h3>Tryby w losowaniu</h3>
      <div className="list-col">
        {MODE_IDS.map((m) => (
          <label key={m} className="row-set">
            <span>{MODES[m].pl}</span>
            <input type="checkbox" checked={settings.modes[m]} onChange={(e) => st.setSettings({ modes: { ...settings.modes, [m]: e.target.checked } })} />
          </label>
        ))}
      </div>

      <h3>Metronom</h3>
      <label className="label" htmlFor="snd">Dźwięk</label>
      <select id="snd" className="field" value={settings.sound} onChange={(e) => { st.setSettings({ sound: e.target.value as ClickSound }); metronome.sound = e.target.value as ClickSound; metronome.preview(); }}>
        {CLICK_SOUNDS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <label className="label" htmlFor="vol" style={{ display: 'block', marginTop: 10 }}>Głośność</label>
      <input id="vol" type="range" min={0} max={100} value={Math.round(settings.volume * 100)} onChange={(e) => st.setSettings({ volume: +e.target.value / 100 })} onPointerUp={() => metronome.preview()} />

      <h3>Granie</h3>
      <label className="row-set"><span>Pełny ekran automatycznie po ▶</span><input type="checkbox" checked={settings.autoFull} onChange={(e) => st.setSettings({ autoFull: e.target.checked })} /></label>
      <label className="row-set"><span>Panel oceny po Stop</span><input type="checkbox" checked={settings.savePanel} onChange={(e) => st.setSettings({ savePanel: e.target.checked })} /></label>
      <p className="hint">iPhone: jeśli metronom milczy, sprawdź przełącznik dzwonka z boku telefonu. Aplikacja próbuje grać mimo trybu cichego, ale nie na każdej wersji iOS się to udaje.</p>

      <SyncSection />

      <h3>Dane</h3>
      <div className="btn-row">
        <button type="button" className="btn" onClick={copyTsv}>Kopiuj Bazę jako TSV</button>
        <button type="button" className="btn" onClick={download}>Pobierz kopię JSON</button>
      </div>
      <p className="hint" role="status" style={{ marginTop: 8 }}>{msg}</p>
      <p className="hint" style={{ marginTop: 18 }}>Rytmy i progresje · {typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'}</p>
    </Sheet>
  );
}
