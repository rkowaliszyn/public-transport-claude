import { describe, expect, it } from 'vitest';
import { PRESETS, nextHit, parseStrumText, regrid, strumFromString, strumToString } from '../src/lib/strums';

describe('strums', () => {
  it('presets are valid 8-grids', () => {
    for (const p of PRESETS) expect(p.cells).toHaveLength(8);
    expect(strumToString(PRESETS[1].cells)).toBe('D-du-udu');
  });
  it('parses text with spaces and arrows, rejects bad length and chars', () => {
    expect(parseStrumText('D - d u - u d u')).toEqual('D-du-udu'.split(''));
    expect(parseStrumText('↓ - ↓ ↑ - ↑ ↓ ↑')).toEqual('d-du-udu'.split(''));
    expect(parseStrumText('D-d')).toBeNull();
    expect(parseStrumText('D-du-udX')).toBeNull();
    expect(parseStrumText('D-du-udu'.repeat(2))).toHaveLength(16);
  });
  it('cycles hits pause -> accent -> down -> up', () => {
    expect(nextHit('-')).toBe('D');
    expect(nextHit('D')).toBe('d');
    expect(nextHit('d')).toBe('u');
    expect(nextHit('u')).toBe('-');
  });
  it('regrids without losing rhythm', () => {
    const c = 'D-du-udu'.split('') as ReturnType<typeof parseStrumText> & string[];
    const sixteen = regrid(c as never, 16);
    expect(sixteen).toHaveLength(16);
    expect(regrid(sixteen, 8)).toEqual(c);
  });
  it('maps stored strings back to presets, else ad-hoc', () => {
    expect(strumFromString('D-du-udu')?.name).toBe('Dół, dół, góra');
    expect(strumFromString('Dddd----')?.id).toBe('adhoc');
    expect(strumFromString('nonsense')).toBeNull();
  });
});
