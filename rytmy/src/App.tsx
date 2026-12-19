import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { FullScreenPlay } from './ui/FullScreenPlay';
import { BaseScreen } from './ui/BaseScreen';
import { HistoryScreen } from './ui/HistoryScreen';
import { LogSheet } from './ui/LogSheet';
import { MetroBar } from './ui/MetroBar';
import { PlayScreen } from './ui/PlayScreen';
import { SaveSheet } from './ui/SaveSheet';
import { SettingsSheet } from './ui/SettingsSheet';
import { togglePlay } from './state/player';
import { useStore, type Tab } from './state/store';

const TABS: [Tab, string, string][] = [
  ['play', 'Graj', '🎸'],
  ['history', 'Historia', '🕘'],
  ['base', 'Baza', '⭐'],
];

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function App() {
  const tab = useStore((s) => s.tab);
  const fullscreen = useStore((s) => s.fullscreen);
  const playing = useStore((s) => s.playing);
  const saveOpen = useStore((s) => s.saveOpen);
  const toast = useStore((s) => s.toast);
  const syncState = useStore((s) => s.sync.state);
  const [settings, setSettings] = useState(false);
  const [log, setLog] = useState(false);
  const taps = useRef<number[]>([]);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  // Keyboard (laptop and Bluetooth page-turner pedals): space = play/stop, R = roll, up/down = tempo.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useStore.getState();
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        if (!s.fullscreen) s.roll();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        s.setBpm(s.deck.bpm + (e.key === 'ArrowUp' ? 1 : -1));
      }
    };
    // a focused button would otherwise also "click" on Space keyup
    const up = (e: KeyboardEvent) => !isTyping(e.target) && (e.key === ' ' || e.code === 'Space') && e.preventDefault();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // 5 taps on the title open the debug log
  const onTitle = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 2500), now];
    if (taps.current.length >= 5) {
      taps.current = [];
      setLog(true);
    }
  };

  return (
    <div className="app">
      {needRefresh && (
        <div className="update" role="alert">
          <span>Jest nowa wersja aplikacji.</span>
          <button type="button" onClick={() => void updateServiceWorker(true)}>Odśwież</button>
        </div>
      )}
      <header className="topbar">
        <h1 className="title" onClick={onTitle}>
          Rytmy i progresje<span className={'sync-dot ' + syncState} aria-hidden="true" />
        </h1>
        <button type="button" className="iconbtn" aria-label="Ustawienia" onClick={() => setSettings(true)}>⚙</button>
      </header>
      <main className="content">
        {tab === 'play' && <PlayScreen />}
        {tab === 'history' && <HistoryScreen />}
        {tab === 'base' && <BaseScreen />}
      </main>

      <MetroBar />
      <nav className="nav" aria-label="Główna nawigacja">
        <div className="nav-in">
          {TABS.map(([k, label, icon]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => useStore.getState().setTab(k)}>
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </nav>

      {fullscreen && playing && <FullScreenPlay />}
      {saveOpen && <SaveSheet />}
      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
      {log && <LogSheet onClose={() => setLog(false)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
