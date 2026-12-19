import { describe, expect, it } from 'vitest';
import { allowedDegrees, derive, firstRootPc, genProg, parseBlock, parseChord, powerChord, resolveBars, rollProgression, shiftTonic, spell, transposeText, transposeToFirst } from '../src/lib/theory';

describe('theory', () => {
  it('spells A aeolian with natural letters', () => {
    const d = derive('A', 'aeolian');
    expect(d.names).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(d.chordNames).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
  });
  it('spells flat keys with each letter once', () => {
    expect(spell('Db', [1, 3, 5, 6, 8, 10, 0])).toEqual(['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C']);
  });
  it('resolves progression bars including split bars', () => {
    const bars = resolveBars('A', 'aeolian', [[1], [6, 4], [4], [1]]);
    expect(bars.map((b) => b.chords.map((c) => c.name))).toEqual([['Am'], ['F', 'Dm'], ['Dm'], ['Am']]);
    expect(bars[1].chords[0].roman).toBe('VI');
    expect(bars[0].chords[0].roman).toBe('i');
  });
  it('allowed degrees skip diminished chords', () => {
    expect(allowedDegrees('aeolian')).not.toContain(2);
    expect(allowedDegrees('ionian')).not.toContain(7);
  });
  it('genProg respects length, unique count, start on I and no repeats', () => {
    for (const mode of ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian'] as const) {
      for (const [k, len] of [[2, 4], [3, 4], [4, 4], [3, 8], [4, 8], [2, 2]] as const) {
        const p = genProg(mode, k, len);
        expect(p).toHaveLength(len);
        expect(p[0]).toBe(1);
        expect(new Set(p).size).toBe(Math.min(k, len, allowedDegrees(mode).length));
        for (let i = 1; i < p.length; i++) expect(p[i]).not.toBe(p[i - 1]);
      }
    }
  });
  it('rollProgression honours the number of bars', () => {
    for (const len of [2, 4, 8] as const) expect(rollProgression('aeolian', { uniq: 0, len })).toHaveLength(len);
    const p = rollProgression('ionian', { uniq: 4, len: 4 });
    expect(new Set(p.map((b) => b[0])).size).toBe(4);
  });
  it('power chords drop quality and bass', () => {
    expect(powerChord('Am')).toBe('A5');
    expect(powerChord('F#dim')).toBe('F#5');
    expect(powerChord('C/G')).toBe('C5');
    expect(powerChord('Bbmaj7')).toBe('Bb5');
  });
});

describe('blocks', () => {
  it('parses one bar per line, splits, repeats, comments and dots', () => {
    const r = parseBlock('Em\nEm A\nAm x2\n# comment\n...\nB7 . .');
    expect(r.errs).toEqual([]);
    expect(r.bars.map((b) => b.chords.map((c) => c.name))).toEqual([['Em'], ['Em', 'A'], ['Am'], ['Am'], ['B7']]);
  });
  it('reports unknown tokens but keeps the rest', () => {
    const r = parseBlock('Em\nHx\nA');
    expect(r.errs).toEqual(['Linia 2: nie rozumiem "Hx"']);
    expect(r.bars.filter((b) => b.ok)).toHaveLength(2);
  });
  it('parses chord qualities', () => {
    expect(parseChord('F#m7')?.pc).toBe(6);
    expect(parseChord('Bbmaj7')?.name).toBe('Bbmaj7');
    expect(parseChord('Q')).toBeNull();
    expect(parseChord('Hello')).toBeNull();
  });
  it('transposes keeping sharps or flats and slash bass', () => {
    expect(transposeText('Em\nAm\nC/G', 2)).toBe('F#m\nBm\nD/A'.replace('F#m', 'F#m'));
    expect(transposeText('C\nF', -1)).toBe('B\nE');
    expect(transposeText('# keep\nE', 1)).toBe('# keep\nF');
  });
  it('transposes to first chord', () => {
    expect(firstRootPc('\nEm A')).toBe(4);
    expect(transposeToFirst('Em\nA', 'G')).toBe('Gm\nC');
  });
  it('shifts tonic by semitones', () => {
    expect(shiftTonic('A', 1)).toBe('Bb');
    expect(shiftTonic('F#', 1)).toBe('G');
    expect(shiftTonic('C', -1)).toBe('B');
  });
});
