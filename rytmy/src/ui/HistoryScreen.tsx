import { useMemo } from 'react';
import { summarize } from '../state/deck';
import { useStore } from '../state/store';
import type { Entry } from '../data/types';

export function HistoryScreen() {
  const history = useStore((s) => s.history);
  const st = useStore.getState();
  const days = useMemo(() => {
    const list = history.filter((e) => !e.deleted).sort((a, b) => (a.id < b.id ? 1 : -1));
    const groups: { date: string; items: Entry[] }[] = [];
    for (const e of list) {
      const g = groups[groups.length - 1];
      if (g && g.date === e.date) g.items.push(e);
      else groups.push({ date: e.date, items: [e] });
    }
    return groups;
  }, [history]);

  if (!days.length) return <p className="empty">Tu pojawi się to, co grałeś. Wylosuj zestaw i naciśnij ▶.</p>;
  return (
    <>
      <p className="hint">Wpis powstaje przy pierwszym odtworzeniu zestawu. Gwiazdka przenosi go do Bazy.</p>
      {days.map((g) => (
        <section key={g.date} className="list-col" aria-label={g.date}>
          <div className="day">{g.date}</div>
          {g.items.map((e) => (
            <div key={e.id} className={'entry' + (e.rating === -1 ? ' rejected' : '')}>
              <button type="button" className="entry-main" onClick={() => (st.loadEntry(e), st.showToast('Wczytano do Graj'))}>
                <div className="entry-chords">{e.chords.join(' · ')}</div>
                <div className="entry-meta">{summarize(e).split(' · ').filter((_, i) => i !== 1).join(' · ')}{e.rating === -1 ? ' · 👎' : ''}</div>
              </button>
              <button type="button" className="star" aria-pressed={e.starred} aria-label={e.starred ? 'Usuń z Bazy' : 'Przenieś do Bazy'} onClick={() => st.setStar(e.id, !e.starred)}>
                {e.starred ? '★' : '☆'}
              </button>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
