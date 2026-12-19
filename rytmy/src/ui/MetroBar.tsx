import { useEffect, useRef, useState } from 'react';
import { togglePlay } from '../state/player';
import { useStore } from '../state/store';

/** −/+ button: one tap = one step, holding speeds up. */
function Step({ delta, label }: { delta: 1 | -1; label: string }) {
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const stop = () => {
    clearTimeout(timers.current.t);
    clearInterval(timers.current.i);
  };
  useEffect(() => stop, []);
  const bump = (n: number) => {
    const s = useStore.getState();
    s.setBpm(s.deck.bpm + delta * n);
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    stop();
    bump(1);
    const t0 = Date.now();
    timers.current.t = setTimeout(() => {
      timers.current.i = setInterval(() => bump(Date.now() - t0 > 1800 ? 5 : 1), 90);
    }, 380);
  };
  return (
    <button
      type="button"
      className="step"
      aria-label={label}
      onPointerDown={down}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && (e.preventDefault(), bump(1))}
    >
      {delta > 0 ? '+' : '−'}
    </button>
  );
}

export function MetroBar() {
  const bpm = useStore((s) => s.deck.bpm);
  const playing = useStore((s) => s.playing);
  const clickOn = useStore((s) => s.clickOn);
  const [edit, setEdit] = useState(false);
  const [txt, setTxt] = useState('');
  const commit = () => {
    const v = parseInt(txt.replace(/\D/g, ''), 10);
    if (v) useStore.getState().setBpm(v);
    setEdit(false);
  };
  return (
    <div className="metrobar" role="region" aria-label="Metronom">
      <div className="metrobar-in">
        <Step delta={-1} label="Wolniej" />
        {edit ? (
          <input
            className="bpm-input"
            inputMode="numeric"
            autoFocus
            maxLength={3}
            value={txt}
            aria-label="Tempo w BPM"
            onChange={(e) => setTxt(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())}
            onFocus={(e) => e.currentTarget.select()}
          />
        ) : (
          <button type="button" className="bpm" aria-label={`Tempo ${bpm} BPM, dotknij aby wpisać`} onClick={() => (setTxt(String(bpm)), setEdit(true))}>
            <b>{bpm}</b>
            <small>BPM</small>
          </button>
        )}
        <Step delta={1} label="Szybciej" />
        <button type="button" className="clickbtn" aria-pressed={clickOn} aria-label={clickOn ? 'Wyłącz klik metronomu' : 'Włącz klik metronomu'} onClick={() => useStore.getState().setClickOn(!clickOn)}>
          {clickOn ? '🔊' : '🔇'}
        </button>
        <button type="button" className="playbtn" aria-label={playing ? 'Stop' : 'Start'} onClick={togglePlay}>
          {playing ? '■' : '▶'}
        </button>
      </div>
    </div>
  );
}
