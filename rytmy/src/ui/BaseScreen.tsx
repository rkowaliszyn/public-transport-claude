import { useMemo, useState } from 'react';
import { resolveDeck, summarize } from '../state/deck';
import { startPlay } from '../state/player';
import { useStore } from '../state/store';
import { parseBlock, transposeText, transposeToFirst, TONICS } from '../lib/theory';
import { HIT_LABEL, nextHit, parseStrumText, regrid, strumToString, type Hit } from '../lib/strums';
import type { BlockRec, Entry, StrumRec } from '../data/types';
import { Sheet } from './Sheet';
import { StrumGrid } from './StrumGrid';

type Seg = 'saved' | 'blocks' | 'strums';

/* ---------- saved entries ---------- */

function EntryDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const e = useStore((s) => s.saved.find((x) => x.id === id));
  const note0 = useStore((s) => s.notes[id]?.text ?? '');
  const [note, setNote] = useState(note0);
  const st = useStore.getState();
  if (!e || e.deleted) return null;
  return (
    <Sheet title="Wpis" onClose={onClose} tall>
      <p className="sum">{summarize(e)}</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => (st.loadEntry(e), onClose())}>Wczytaj do Graj</button>
      </div>
      <h3>Ocena</h3>
      <div className="seg">
        {([-1, 0, 1] as const).map((r) => (
          <button key={r} type="button" aria-pressed={e.rating === r} onClick={() => st.patchEntry(id, { rating: r })}>{r === 1 ? '👍' : r === -1 ? '👎' : '–'}</button>
        ))}
      </div>
      <h3>Notatka (charakter)</h3>
      <textarea className="field" rows={3} value={note} placeholder="np. brzmi smutno, za wolne, dobry refren" onChange={(ev) => (setNote(ev.target.value), st.setNote(id, ev.target.value))} />
      <h3>Wniosek</h3>
      <textarea className="field" rows={3} value={e.conclusion} placeholder="Co zadziałało, co nie" onChange={(ev) => st.patchEntry(id, { conclusion: ev.target.value })} />
      <p className="hint" style={{ marginTop: 6 }}>Repo jest publiczne: nie wpisuj tu danych osobowych.</p>
      <div className="btn-row" style={{ marginTop: 14 }}>
        <button type="button" className="btn danger" onClick={() => window.confirm('Usunąć ten wpis z Bazy?') && (st.deleteEntry(id), onClose())}>Usuń wpis</button>
      </div>
    </Sheet>
  );
}

function SavedList() {
  const saved = useStore((s) => s.saved);
  const [open, setOpen] = useState<string | null>(null);
  const [fKey, setFKey] = useState('');
  const [fMode, setFMode] = useState('');
  const [fRate, setFRate] = useState('');
  const list = useMemo(() => saved.filter((e) => !e.deleted).sort((a, b) => (a.id < b.id ? 1 : -1)), [saved]);
  const keys = [...new Set(list.map((e) => e.key).filter(Boolean))].sort();
  const modes = [...new Set(list.map((e) => e.mode).filter(Boolean))].sort();
  const shown = list.filter((e) => (!fKey || e.key === fKey) && (!fMode || e.mode === fMode) && (!fRate || String(e.rating) === fRate));
  const hasNote = useStore((s) => s.notes);

  return (
    <>
      <div className="filters">
        <select className="field" aria-label="Filtr: tonacja" value={fKey} onChange={(e) => setFKey(e.target.value)}>
          <option value="">Tonacja</option>
          {keys.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="field" aria-label="Filtr: tryb" value={fMode} onChange={(e) => setFMode(e.target.value)}>
          <option value="">Tryb</option>
          {modes.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="field" aria-label="Filtr: ocena" value={fRate} onChange={(e) => setFRate(e.target.value)}>
          <option value="">Ocena</option>
          <option value="1">👍</option>
          <option value="0">bez oceny</option>
          <option value="-1">👎</option>
        </select>
      </div>
      {!list.length && <p className="empty">Baza jest pusta. Po graniu naciśnij 👍 albo gwiazdkę w Historii.</p>}
      {list.length > 0 && !shown.length && <p className="empty">Nic nie pasuje do filtrów.</p>}
      <div className="list-col">
        {shown.map((e: Entry) => (
          <button key={e.id} type="button" className="entry entry-main" style={{ padding: '10px 12px' }} onClick={() => setOpen(e.id)}>
            <div style={{ flex: 1 }}>
              <div className="entry-chords">{e.chords.join(' · ')}</div>
              <div className="entry-meta">{e.date} · {e.key ? `${e.key} ${e.mode}` : 'własne'} · {e.strumName || e.strum} · {e.bpm} BPM {e.rating === 1 ? '· 👍' : e.rating === -1 ? '· 👎' : ''}{hasNote[e.id] ? ' · 📝' : ''}</div>
            </div>
          </button>
        ))}
      </div>
      {open && <EntryDetail id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------- blocks ---------- */

function Block({ b }: { b: BlockRec }) {
  const st = useStore.getState();
  const pb = parseBlock(b.text);
  const practice = () => {
    if (st.practiceBlock(b.id)) startPlay();
  };
  return (
    <div className="blk">
      <div className="blk-head">
        <input className="field" aria-label="Nazwa bloku" value={b.name} onChange={(e) => st.updateBlock(b.id, { name: e.target.value })} />
        <input className="field rep" type="number" min={1} max={16} aria-label="Powtórzeń" value={b.rep} onChange={(e) => st.updateBlock(b.id, { rep: Math.max(1, Math.min(16, +e.target.value || 1)) })} />
      </div>
      <textarea className="field mono" rows={6} spellCheck={false} aria-label="Takty bloku, jeden w linii" value={b.text} placeholder={'Em\nEm A\nAm x2'} onChange={(e) => st.updateBlock(b.id, { text: e.target.value })} />
      <div className="btn-row">
        <button type="button" className="btn small" aria-label="Transpozycja o półton w dół" onClick={() => st.updateBlock(b.id, { text: transposeText(b.text, -1) })}>−1</button>
        <button type="button" className="btn small" aria-label="Transpozycja o półton w górę" onClick={() => st.updateBlock(b.id, { text: transposeText(b.text, 1) })}>+1</button>
        <select className="field" style={{ width: 'auto' }} aria-label="Pierwszy akord na" value="" onChange={(e) => e.target.value && st.updateBlock(b.id, { text: transposeToFirst(b.text, e.target.value) })}>
          <option value="">Pierwszy akord na…</option>
          {TONICS.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <div className="pbars">{pb.bars.map((x, i) => <span key={i} className={'pbar' + (x.ok ? '' : ' bad')}>{i + 1} {x.label}</span>)}</div>
      <p className="err">{pb.errs.join('. ')}</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={practice}>Ćwicz blok</button>
        <button type="button" className="btn danger" onClick={() => window.confirm(`Usunąć blok „${b.name}”?`) && st.deleteBlock(b.id)}>Usuń</button>
      </div>
    </div>
  );
}

function Blocks() {
  const blocks = useStore((s) => s.blocks).filter((b) => !b.deleted);
  const st = useStore.getState();
  return (
    <>
      <p className="hint">Jedna linia to jeden takt. Dwa akordy w linii dzielą takt na pół (np. <code>Em A</code>), dopisek <code>x2</code> powtarza takt. Linie zaczynające się od # to komentarze.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => st.addBlock()}>Dodaj blok</button>
        <button type="button" className="btn" onClick={() => st.addBlock({ name: 'Z losowania', text: blockTextFromDeck() })}>Progresję z losowania do nowego bloku</button>
        <button type="button" className="btn" disabled={!blocks.length} onClick={() => st.practiceBlock('all') && startPlay()}>Wczytaj całość</button>
      </div>
      {!blocks.length && <p className="empty">Nie masz jeszcze bloków. Dodaj pierwszy albo zapisz progresję z Graj.</p>}
      {blocks.map((b) => <Block key={b.id} b={b} />)}
    </>
  );
}

function blockTextFromDeck(): string {
  return resolveDeck(useStore.getState().deck).map((b) => b.chords.map((c) => c.name).join(' ')).join('\n');
}

/* ---------- custom strums ---------- */

function StrumEditor({ r }: { r: StrumRec }) {
  const st = useStore.getState();
  const cells = (parseStrumText(r.strum) ?? []) as Hit[];
  const [txt, setTxt] = useState(r.strum.split('').join(' '));
  const [err, setErr] = useState('');
  const set = (cs: Hit[]) => (st.updateStrum(r.id, { strum: strumToString(cs) }), setTxt(cs.join(' ')), setErr(''));
  return (
    <div className="blk">
      <input className="field" aria-label="Nazwa bicia" style={{ fontWeight: 600 }} value={r.name} onChange={(e) => st.updateStrum(r.id, { name: e.target.value })} />
      <div className="btn-row" style={{ alignItems: 'center' }}>
        <div className="seg" style={{ width: 150 }}>
          {([8, 16] as const).map((n) => (
            <button key={n} type="button" aria-pressed={cells.length === n} onClick={() => cells.length !== n && set(regrid(cells, n))}>{n}</button>
          ))}
        </div>
        <label className="row-set" style={{ gap: 8 }}><input type="checkbox" checked={r.pm} onChange={(e) => st.updateStrum(r.id, { pm: e.target.checked })} />palm mute</label>
      </div>
      <StrumGrid cells={cells} onCell={(i) => set(cells.map((h, k) => (k === i ? nextHit(h) : h)))} label="Edytor bicia" />
      <p className="hint">Stuknij pole: pauza → {HIT_LABEL.D} → {HIT_LABEL.d} → {HIT_LABEL.u}.</p>
      <input
        className="field mono"
        aria-label="Bicie jako tekst"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        value={txt}
        onChange={(e) => {
          setTxt(e.target.value);
          const out = parseStrumText(e.target.value);
          if (out) (st.updateStrum(r.id, { strum: strumToString(out) }), setErr(''));
          else setErr('Użyj znaków D, d, u i minus, razem 8 lub 16.');
        }}
      />
      <p className="err">{err}</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => (st.setStrum({ id: r.id, name: r.name, cells, pm: r.pm }), st.setLock('strum', true), st.setTab('play'), st.showToast('Bicie ustawione w Graj'))}>Użyj w Graj</button>
        <button type="button" className="btn danger" onClick={() => window.confirm(`Usunąć bicie „${r.name}”?`) && st.deleteStrum(r.id)}>Usuń</button>
      </div>
    </div>
  );
}

function Strums() {
  const strums = useStore((s) => s.strums).filter((r) => !r.deleted);
  const st = useStore.getState();
  return (
    <>
      <p className="hint">Siatka 8 lub 16 uderzeń: pauza, dół z akcentem, dół, góra. Albo wpisz tekstem, np. <code>D - d u - u d u</code>. Aplikacja nie gra akordów, więc bicie sprawdzasz na gitarze z podświetleniem w Graj.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => st.addStrum()}>Dodaj bicie</button>
        <button type="button" className="btn" onClick={() => st.addStrum(useStore.getState().deck.strum)}>Kopiuj bicie z Graj</button>
      </div>
      {!strums.length && <p className="empty">Nie masz jeszcze własnych bić.</p>}
      {strums.map((r) => <StrumEditor key={r.id} r={r} />)}
    </>
  );
}

export function BaseScreen() {
  const [seg, setSeg] = useState<Seg>('saved');
  return (
    <>
      <div className="seg" role="tablist" aria-label="Baza">
        {([['saved', 'Zapisane'], ['blocks', 'Bloki'], ['strums', 'Bicia']] as [Seg, string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-pressed={seg === k} aria-selected={seg === k} onClick={() => setSeg(k)}>{label}</button>
        ))}
      </div>
      {seg === 'saved' && <SavedList />}
      {seg === 'blocks' && <Blocks />}
      {seg === 'strums' && <Strums />}
    </>
  );
}
