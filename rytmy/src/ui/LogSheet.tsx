import { useEffect, useState } from 'react';
import { getLog, subscribeLog } from '../lib/log';
import { Sheet } from './Sheet';

export function LogSheet({ onClose }: { onClose: () => void }) {
  const [txt, setTxt] = useState(getLog());
  const [msg, setMsg] = useState('');
  useEffect(() => subscribeLog(() => setTxt(getLog())), []);
  return (
    <Sheet title="Dziennik zdarzeń" onClose={onClose}>
      <textarea className="log" readOnly value={txt} aria-label="Dziennik zdarzeń" />
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(txt).then(() => setMsg('Skopiowano.'), () => setMsg('Nie udało się skopiować.'))}>Kopiuj dziennik</button>
        <span className="hint" style={{ alignSelf: 'center' }}>{msg}</span>
      </div>
    </Sheet>
  );
}
