import { useEffect, useState } from 'react';
import { summarize } from '../state/deck';
import { useStore } from '../state/store';
import { Sheet } from './Sheet';

/** Shown right after Stop: one tap on 👍 saves, 👎 rejects, the note is optional. */
export function SaveSheet() {
  const id = useStore((s) => s.currentId);
  const entry = useStore((s) => s.history.find((e) => e.id === id && !e.deleted));
  const [rating, setRating] = useState<0 | 1>(0);
  const [note, setNote] = useState('');
  const st = useStore.getState();

  const close = (keepNote = true) => {
    if (keepNote && id && rating === 1 && note.trim()) st.setNote(id, note);
    st.setSaveOpen(false);
  };
  useEffect(() => {
    if (!entry) useStore.getState().setSaveOpen(false);
  }, [entry]);
  if (!entry || !id) return null;
  return (
    <Sheet title="Jak poszło?" onClose={() => close()}>
      <p className="sum">{summarize(entry)}</p>
      <div className="rate">
        <button type="button" aria-pressed={rating === 1} aria-label="Dobre, zapisz do Bazy" onClick={() => (st.rateEntry(id, 1), setRating(1), st.showToast('Zapisano w Bazie ⭐'))}>👍</button>
        <button type="button" aria-label="Odrzuć" onClick={() => (st.rateEntry(id, -1), st.setSaveOpen(false), st.showToast('Odrzucone'))}>👎</button>
      </div>
      <label className="label" htmlFor="save-note">Notatka (opcjonalnie)</label>
      <textarea id="save-note" className="field" rows={3} placeholder="np. brzmi smutno, za wolne, dobry refren" value={note} onChange={(e) => setNote(e.target.value)} style={{ marginTop: 6 }} />
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            st.saveEntry(id, note);
            if (rating === 0) st.showToast('Zapisano w Bazie ⭐');
            st.setSaveOpen(false);
          }}
        >
          {rating === 1 ? 'Gotowe' : 'Zapisz'}
        </button>
        <button type="button" className="btn" onClick={() => close(false)}>Pomiń</button>
      </div>
    </Sheet>
  );
}
