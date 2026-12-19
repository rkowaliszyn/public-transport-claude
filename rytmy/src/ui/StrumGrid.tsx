import { HIT_LABEL, HIT_SYMBOL, countLabels, type Hit } from '../lib/strums';

interface Props {
  cells: readonly Hit[];
  /** highlighted step (0-based) while playing */
  now?: number | null;
  /** when set, cells are buttons that report their index */
  onCell?: (i: number) => void;
  label?: string;
}

const cls = (h: Hit, now: boolean) => 'hit' + (h === 'D' ? ' acc' : '') + (h === 'u' ? ' up' : '') + (h === '-' ? ' rest' : '') + (now ? ' now' : '');

export function StrumGrid({ cells, now = null, onCell, label = 'Bicie' }: Props) {
  const c = countLabels(cells.length);
  return (
    <div className={'strum' + (cells.length === 16 ? ' g16' : '')} role="group" aria-label={label}>
      {cells.map((h, i) =>
        onCell ? (
          <button key={i} type="button" className={cls(h, now === i)} onClick={() => onCell(i)} aria-label={`Pole ${c[i]}: ${HIT_LABEL[h]}`}>
            <small>{c[i]}</small>
            <span>{HIT_SYMBOL[h]}</span>
          </button>
        ) : (
          <div key={i} className={cls(h, now === i)} aria-label={`${c[i]}: ${HIT_LABEL[h]}`}>
            <small>{c[i]}</small>
            <span>{HIT_SYMBOL[h]}</span>
          </div>
        ),
      )}
    </div>
  );
}
