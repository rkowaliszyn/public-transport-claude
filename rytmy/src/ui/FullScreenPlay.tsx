import { useEffect } from 'react';
import { stopPlay, usePlayhead } from '../state/player';
import { resolveDeck } from '../state/deck';
import { useStore } from '../state/store';
import { chordIndexAt } from '../lib/theory';
import { StrumGrid } from './StrumGrid';

/** Full-screen playing mode: a board readable from arm's length. The only control is a big stop. */
export function FullScreenPlay() {
  const deck = useStore((s) => s.deck);
  const ph = usePlayhead();

  // keep the screen awake while the mode is open
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const get = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
        if (gone) void lock?.release();
      } catch {
        /* not allowed / not supported */
      }
    };
    void get();
    const onVis = () => document.visibilityState === 'visible' && void get();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stopPlay();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const bars = resolveDeck(deck);
  const bi = ph.active ? ph.bar : 0;
  const bar = bars[bi] ?? bars[0];
  const ci = ph.active ? chordIndexAt(bar.chords.length, ph.beat) : 0;
  const cur = bar.chords[ci];
  let next = bar.chords[ci + 1];
  if (!next) next = (bars[(bi + 1) % bars.length] ?? bar).chords[0];

  return (
    <div className="fs" role="dialog" aria-label="Tryb grania">
      <div className="fs-top">
        <span>Takt {bi + 1}/{bars.length}</span>
        <span>{deck.bpm} BPM</span>
      </div>
      <div className="fs-stage">
        <div className="fs-now" aria-live="off">
          <span className="nm">{cur.name}</span>
          {'roman' in cur && cur.roman ? <span className="rn">{cur.roman}</span> : null}
        </div>
        <div className="fs-next">
          <small>Dalej</small>
          <span className="nm">{next.name}</span>
        </div>
      </div>
      <div className="fs-dots" aria-label="Uderzenie">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={(ph.active && ph.beat === i ? 'on' : '') + (i === 0 ? ' one' : '')} />
        ))}
      </div>
      <div className="fs-strum">
        <StrumGrid cells={deck.strum.cells} now={ph.active ? ph.step : null} />
      </div>
      <button type="button" className="fs-stop" onClick={stopPlay} aria-label="Stop">■ STOP</button>
    </div>
  );
}
