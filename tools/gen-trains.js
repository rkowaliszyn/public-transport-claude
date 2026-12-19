// Generuje odjazdy pociągów (Koleje Dolnośląskie + PolRegio, bez Intercity) między Psim Polem a Szczepinem
// z GTFS-a mkuran.pl (https://mkuran.pl/gtfs/polish_trains.zip) i wpisuje je do app/data/schedule.js.
// Użycie: node tools/gen-trains.js <folder-z-rozpakowanym-gtfs>
const fs = require('fs'), vm = require('vm'), path = require('path');
const { buildPeriods } = require('./periods');
const DIR = process.argv[2];
if (!DIR) { console.error('Podaj folder z rozpakowanym GTFS'); process.exit(1); }

const SZ = '264901', PP = '59246';               // Wrocław Szczepin, Wrocław Psie Pole (stop_id rodziców)
const AGENCIES = new Set(['KD', 'PR']);          // KD = Koleje Dolnośląskie, PR = PolRegio (REGIO)

function csv(f) {
  const L = fs.readFileSync(path.join(DIR, f), 'utf8').split(/\r?\n/).filter(Boolean), h = L[0].split(',');
  return L.slice(1).map(l => {
    const c = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; }
    c.push(cur); const o = {}; h.forEach((k, i) => o[k] = c[i]); return o;
  });
}
const stops = csv('stops.txt'), stopById = Object.fromEntries(stops.map(s => [s.stop_id, s]));
const parent = id => (stopById[id] && stopById[id].parent_station) || id;
const ours = new Set(stops.filter(s => [SZ, PP].includes(s.stop_id) || [SZ, PP].includes(s.parent_station)).map(s => s.stop_id));
const routes = Object.fromEntries(csv('routes.txt').map(r => [r.route_id, r]));
const trips = Object.fromEntries(csv('trips.txt').map(t => [t.trip_id, t]));
const byTrip = {};
csv('stop_times.txt').filter(x => ours.has(x.stop_id)).forEach(x => (byTrip[x.trip_id] = byTrip[x.trip_id] || []).push(x));
const dates = {};
csv('calendar_dates.txt').forEach(c => { if (c.exception_type === '1') (dates[c.service_id] = dates[c.service_id] || []).push(c.date); });
const iso = d => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);

// odjazdy[miejsce][data] = [[godz, linia, przez]]
const dep = { 'pkp-psie-pole': {}, 'pkp-szczepin': {} };
for (const [id, xs] of Object.entries(byTrip)) {
  const t = trips[id], r = routes[t.route_id];
  if (!AGENCIES.has(r.agency_id)) continue;
  const a = xs.find(x => parent(x.stop_id) === SZ), b = xs.find(x => parent(x.stop_id) === PP);
  if (!a || !b) continue;
  const fromSz = +a.stop_sequence < +b.stop_sequence, from = fromSz ? a : b;
  const place = fromSz ? 'pkp-szczepin' : 'pkp-psie-pole';
  const pm = /^(\d+) t\./.exec(stopById[from.stop_id].stop_name || '');
  // 4th element = GTFS agency id (KD or PR); the app turns it into the KD / REGIO badge.
  const row = [from.departure_time.slice(0, 5), r.route_short_name, (pm ? 'peron ' + pm[1] + ' → ' : '→ ') + t.trip_headsign, r.agency_id];
  for (const d of dates[t.service_id] || []) (dep[place][iso(d)] = dep[place][iso(d)] || []).push(row);
}

const cmp = (x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]);

const file = path.join(__dirname, '..', 'app', 'data', 'schedule.js');
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
const S = ctx.window.SCHEDULE;
const feedInfo = csv('feed_info.txt')[0], feedEnd = feedInfo.feed_end_date, feedStart = feedInfo.feed_start_date;
for (const place of Object.keys(dep)) {
  const ps = buildPeriods(dep[place], cmp, { from: feedStart ? iso(feedStart) : null, to: iso(feedEnd) });
  S.places[place].periods = ps; delete S.places[place].deps;
  S.places[place].validTo = iso(feedEnd);
  S.places[place].updatedAt = new Date().toISOString().slice(0, 10);   // generation date, shown on the Status tab
  console.log(place, ps.map(p => { const t = Object.keys(p.deps)[0]; return `${t} ${p.from}..${p.to}${p.skip ? ' skip ' + p.skip.length : ''}: ${p.deps[t].length}`; }));
}
S.meta.note = 'Pociagi KD i PolRegio: GTFS mkuran.pl. Wszystkie dni: robocze, soboty, niedziele. Reszta: brak danych.';
let js = JSON.stringify(S, null, 2).replace(/\[\s*("[^"\[\]]*"),\s*("[^"\[\]]*"),\s*("[^"\[\]]*")(?:,\s*("[^"\[\]]*"))?\s*\]/g, (m, a, b, c, d) => '[' + [a, b, c, d].filter(Boolean).join(', ') + ']');
fs.writeFileSync(file, '// Rozkład jazdy (format opisany w README). Pociągi generuje tools/gen-trains.js.\nwindow.SCHEDULE = ' + js + ';\n');
