import { useMemo, useState } from 'react';
import { resolveDeck } from '../state/deck';
import { startPlay } from '../state/player';
import { usePlayhead } from '../state/player';
import { allStrums, useStore } from '../state/store';
import { MODES, MODE_IDS, TONICS, chordIndexAt, collapseNames, derive, powerChord, roman } from '../lib/theory';
import { strumToString } from '../lib/strums';
import { Sheet } from './Sheet';
import { StrumGrid } from './StrumGrid';

function Lock({ k, label }: { k: 'key' | 'prog' | 'strum'; label: string }) {
  const on = useStore((s) => s.locks[k]);
  return (
    <button type="button" className="lock" aria-pressed={on} aria-label={`${on ? 'Odblokuj' : 'Zablokuj'}: ${label}`} title={on ? 'Zamknięte: Losuj tego nie zmienia' : 'Otwarte: Losuj to zmieni'} onClick={() => useStore.getState().setLock(k, !on)}>
      {on ? '🔒' : '🔓'}
    </button>
  );
}

function KeyPanel({ onClose }: { onClose: () => void }) {
  const deck = useStore((s) => s.deck);
  const st = useStore.getState();
  return (
    <Sheet title="Tonacja i tryb" onClose={onClose}>
      <h3>Dźwięk</h3>
      <div className="grid-keys">
        {TONICS.map((t) => (
          <button key={t} type="button" className="opt" aria-pressed={deck.key === t} onClick={() => st.setTonic(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={() => st.shiftTonic(-1)} aria-label="Półton w dół">−1 półton</button>
        <button type="button" className="btn" onClick={() => st.shiftTonic(1)} aria-label="Półton w górę">+1 półton</button>
      </div>
      <h3>Tryb</h3>
      <div className="list-col">
        {MODE_IDS.map((m) => (
          <button key={m} type="button" className="opt wide" aria-pressed={deck.mode === m} onClick={() => st.setMode(m)}>
            <span>{MODES[m].pl}</span>
            <span className="rn">{m}</span>
          </button>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>Zmiana trybu losuje nową progresję, chyba że progresja jest zamknięta 🔒.</p>
    </Sheet>
  );
}

function ProgPanel({ onClose }: { onClose: () => void }) {
  const o = useStore((s) => s.progOpts);
  const st = useStore.getState();
  return (
    <Sheet title="Progresja" onClose={onClose}>
      <h3>Unikalne akordy</h3>
      <div className="seg">
        {([0, 2, 3, 4] as const).map((k) => (
          <button key={k} type="button" aria-pressed={o.uniq === k} onClick={() => st.setProgOpts({ uniq: k })}>{k === 0 ? 'Dowolnie' : k}</button>
        ))}
      </div>
      <h3>Liczba taktów</h3>
      <div className="seg">
        {([2, 4, 8] as const).map((k) => (
          <button key={k} type="button" aria-pressed={o.len === k} onClick={() => st.setProgOpts({ len: k })}>{k}</button>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>Zmiana tych ustawień od razu losuje nową progresję.</p>
    </Sheet>
  );
}

function ChordPicker({ bar, idx, onClose }: { bar: number; idx: number; onClose: () => void }) {
  const deck = useStore((s) => s.deck);
  const st = useStore.getState();
  const d = derive(deck.key, deck.mode);
  const b = deck.bars[bar];
  if (!b) return null;
  return (
    <Sheet title={`Takt ${bar + 1}${b.length > 1 ? `, akord ${idx + 1}` : ''}`} onClose={onClose}>
      <div className="list-col">
        {d.chordNames.map((name, i) => (
          <button key={i} type="button" className="opt wide" aria-pressed={b[idx] === i + 1} onClick={() => (st.setChord(bar, idx, i + 1), onClose())}>
            <span style={{ font: '700 24px var(--fd)' }}>{name}</span>
            <span className="rn">{roman(i + 1, d.qualities[i])}</span>
          </button>
        ))}
      </div>
      <h3>Akordów w takcie</h3>
      <div className="seg">
        {([1, 2, 4] as const).map((n) => (
          <button key={n} type="button" aria-pressed={b.length === n} onClick={() => st.setSplit(bar, n)}>{n}</button>
        ))}
      </div>
      <div className="btn-row" style={{ marginTop: 14 }}>
        <button type="button" className="btn" onClick={() => (st.dupBar(bar), onClose())}>Powiel takt</button>
        <button type="button" className="btn danger" disabled={deck.bars.length <= 1} onClick={() => (st.removeBar(bar), onClose())}>Usuń takt</button>
      </div>
      <p className="hint" style={{ marginTop: 10 }}>Ręczna zmiana zamyka progresję 🔒, żeby Losuj jej nie nadpisał.</p>
    </Sheet>
  );
}

function StrumPicker({ onClose }: { onClose: () => void }) {
  const strums = useStore((s) => s.strums);
  const cur = useStore((s) => strumToString(s.deck.strum.cells));
  const list = useMemo(() => allStrums(strums), [strums]);
  return (
    <Sheet title="Bicie" onClose={onClose}>
      <div className="list-col">
        {list.map((s) => (
          <button key={s.id} type="button" className="opt wide" aria-pressed={strumToString(s.cells) === cur} onClick={() => (useStore.getState().setStrum(s), onClose())}>
            <span>{s.name}{s.builtin ? '' : ' (moje)'}</span>
            <span className="rn">{strumToString(s.cells)}</span>
          </button>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>Własne bicia tworzysz w Bazie.</p>
    </Sheet>
  );
}

export function PlayScreen() {
  const deck = useStore((s) => s.deck);
  const playing = useStore((s) => s.playing);
  const roll = useStore((s) => s.roll);
  const ph = usePlayhead();
  const [panel, setPanel] = useState<null | 'key' | 'prog' | 'strum' | { bar: number; idx: number }>(null);

  const bars = resolveDeck(deck);
  const d = derive(deck.key, deck.mode);
  const live = playing && ph.active;
  const flat = collapseNames(bars.flatMap((b) => b.chords.map((c) => c.name)));
  const dense = bars.length > 4;

  const pick = (bar: number, idx: number) => {
    if (deck.custom) return useStore.getState().showToast('Takty z bloku edytujesz w Bazie.');
    setPanel({ bar, idx });
  };
  const goFull = () => {
    startPlay();
    useStore.getState().setFullscreen(true);
  };

  return (
    <>
      <section className="card" aria-label="Tonacja i tryb">
        <div className="card-head">
          <span className="label">Tonacja i tryb</span>
          <Lock k="key" label="tonacja i tryb" />
        </div>
        <button type="button" className="chipbtn" onClick={() => setPanel('key')} aria-label={deck.custom ? `Własne akordy: ${deck.custom.label}` : `Tonacja ${deck.key} ${MODES[deck.mode].pl}, dotknij aby zmienić`}>
          {deck.custom ? (
            <>
              <span className="big">♪</span>
              <span className="mode block">{deck.custom.label}</span>
            </>
          ) : (
            <>
              <span className="big">{deck.key}</span>
              <span className="mode">{MODES[deck.mode].pl}</span>
            </>
          )}
          <span className="caret">▾</span>
        </button>
        {deck.custom ? (
          <p className="hint" style={{ marginTop: 8 }}>Własne akordy z bloku, bez tonacji. Tonacja i tryb wrócą po „Wróć do losowania”.</p>
        ) : (
          <div className="scale">{d.scale.map((n, i) => (i === 0 ? <b key={i}>{n} </b> : <span key={i}>{n} </span>))}</div>
        )}
      </section>

      <section className="card" aria-label="Progresja">
        <div className="card-head">
          <span className="label">Progresja</span>
          <div className="card-actions">
            <button type="button" className="btn small" onClick={() => setPanel('prog')}>Takty ⋯</button>
            <button type="button" className="btn small" onClick={goFull}>Pełny ekran</button>
            <Lock k="prog" label="progresja" />
          </div>
        </div>
        {deck.custom && (
          <p className="custom-label">
            Blok: {deck.custom.label} ·{' '}
            <button type="button" className="btn small" onClick={() => useStore.getState().clearCustom()}>Wróć do losowania</button>
          </p>
        )}
        <div className={'bars' + (bars.length <= 2 ? ' two' : '') + (dense ? ' dense' : '')}>
          {bars.map((b, i) => {
            const n = b.chords.length;
            const curChord = live && ph.bar === i ? chordIndexAt(n, ph.beat) : -1;
            return (
              <div key={i} className={`bar s${Math.min(n, 4)}` + (live && ph.bar === i ? ' now' : '')}>
                <span className="bar-num">{i + 1}</span>
                {b.chords.map((c, j) => (
                  <button key={j} type="button" className={'chord' + (curChord === j ? ' now' : '')} onClick={() => pick(i, j)} aria-label={`Takt ${i + 1}: ${c.name}`}>
                    <span className="nm">{c.name}</span>
                    {c.roman && <span className="rn">{c.roman}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="power">Power chordy: <b>{flat.map(powerChord).join(' ')}</b></div>
      </section>

      <section className="card" aria-label="Bicie">
        <div className="card-head">
          <span className="label">Bicie</span>
          <div className="card-actions">
            <button type="button" className="btn small" onClick={() => setPanel('strum')}>Zmień</button>
            <Lock k="strum" label="bicie" />
          </div>
        </div>
        <div className="strum-name">
          <b>{deck.strum.name}</b>
          <span className="tag">{deck.strum.pm ? 'palm mute' : 'otwarte'}</span>
        </div>
        <StrumGrid cells={deck.strum.cells} now={live ? ph.step : null} />
      </section>

      <button type="button" className="roll-btn" onClick={roll}>LOSUJ</button>

      {panel === 'key' && <KeyPanel onClose={() => setPanel(null)} />}
      {panel === 'prog' && <ProgPanel onClose={() => setPanel(null)} />}
      {panel === 'strum' && <StrumPicker onClose={() => setPanel(null)} />}
      {panel && typeof panel === 'object' && <ChordPicker bar={panel.bar} idx={panel.idx} onClose={() => setPanel(null)} />}
    </>
  );
}
