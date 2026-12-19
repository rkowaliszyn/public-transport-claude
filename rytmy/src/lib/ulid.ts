// Minimal ULID (26 chars Crockford base32, sortable by time). Used as entry id for conflict-free merging.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function ulid(now: number = Date.now(), rand: () => number = Math.random): string {
  let t = now;
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let r = '';
  const buf = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(16)) : null;
  for (let i = 0; i < 16; i++) r += ALPHABET[(buf ? buf[i] : Math.floor(rand() * 256)) % 32];
  return time + r;
}
