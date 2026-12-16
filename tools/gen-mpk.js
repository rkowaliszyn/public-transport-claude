// Generuje odjazdy MPK Wrocław (autobusy i tramwaje) z plików GTFS Otwartego Wrocławia
// (https://opendata.cui.wroclaw.pl, zbiór "Rozkład jazdy transportu publicznego") i wpisuje je do app/data/schedule.js.
// Użycie: node tools/gen-mpk.js <folder-GTFS-starszy> <folder-GTFS-nowszy> ...
// Nowszy plik nadpisuje starszy w dniach, w których oba obowiązują.
const fs = require('fs'), vm = require('vm'), path = require('path');
const DIRS = process.argv.slice(2);
if (!DIRS.length) { console.error('Podaj foldery z rozpakowanymi plikami GTFS (od najstarszego)'); process.exit(1); }

// Miejsca: przystanek + warunek "dalej jedzie w Twoją stronę" + opis (przez)
const PLACES = {
  'mpk-psie-pole': {   // z domu: przystanek "Psie Pole", autobusy jadące przez Kromera lub Brucknera
    lines: ['111', '121', '128', '131', '911', '914', '924', '961', 'D'],   // linie z Twojej tablicy na lodówce
    from: n => n === 'Psie Pole',
    later: n => /BR[UÜ]CKNERA|KROMERA/i.test(n),
    // te linie łapiesz przy Kromera, pozostałe przy Brucknera (dojście 9 min w obu przypadkach)
    via: (stop, trip, later, line) => (['128', '914', '924'].includes(line) ? 'Kromera' : 'Brucknera')
  },
  'mpk-jp2': {         // z biura: pl. Jana Pawła II w stronę pl. Grunwaldzkiego (tramwaje 10, 12, 13 i autobusy)
    from: n => /^PL\. JANA PAWŁA II/i.test(n),
    later: n => /^PL\. GRUNWALDZKI/i.test(n),
    via: (stop, trip) => '→ ' + trip.trip_headsign
  }
};

function csv(dir, f) {
  const L = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), h = L[0].split(',');
  return L.slice(1).map(l => {
    const c = []; let cur = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; }
    c.push(cur); const o = {}; h.forEach((k, i) => o[k] = c[i]); return o;
  });
}
const iso = d => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// dep[miejsce][data] = [[godz, linie, przez]]
const dep = {}; Object.keys(PLACES).forEach(p => dep[p] = {});
let maxEnd = '';
DIRS.forEach(dir => {
  const stops = csv(dir, 'stops.txt'), byId = Object.fromEntries(stops.map(s => [s.stop_id, s]));
  const routes = Object.fromEntries(csv(dir, 'routes.txt').map(r => [r.route_id, r]));
  const trips = Object.fromEntries(csv(dir, 'trips.txt').map(t => [t.trip_id, t]));
  const cal = csv(dir, 'calendar.txt'), exc = csv(dir, 'calendar_dates.txt');
  const start = cal.reduce((m, c) => (!m || c.start_date < m ? c.start_date : m), ''), end = cal.reduce((m, c) => (c.end_date > m ? c.end_date : m), '');
  if (iso(end) > maxEnd) maxEnd = iso(end);
  // daty tego pliku, w których ma być nadpisanie starszych
  const dates = []; for (let d = new Date(iso(start) + 'T12:00:00'); d <= new Date(iso(end) + 'T12:00:00'); d.setDate(d.getDate() + 1)) dates.push(d.toISOString().slice(0, 10));
  const runs = (svc, date) => {
    const c = cal.find(x => x.service_id === svc), ymd = date.replace(/-/g, '');
    const e = exc.find(x => x.service_id === svc && x.date === ymd);
    if (e) return e.exception_type === '1';
    return !!c && c[DOW[new Date(date + 'T12:00:00').getDay()]] === '1' && c.start_date <= ymd && ymd <= c.end_date;
  };
  const sel = {}, lat = {};
  Object.entries(PLACES).forEach(([id, p]) => {
    sel[id] = new Set(stops.filter(s => p.from(s.stop_name)).map(s => s.stop_id));
    lat[id] = new Set(stops.filter(s => p.later(s.stop_name)).map(s => s.stop_id));
  });
  const interesting = new Set([].concat(...Object.values(sel).map(s => [...s]), ...Object.values(lat).map(s => [...s])));
  const byTrip = {};
  csv(dir, 'stop_times.txt').forEach(x => { if (interesting.has(x.stop_id)) (byTrip[x.trip_id] = byTrip[x.trip_id] || []).push(x); });
  const fresh = {}; Object.keys(PLACES).forEach(p => fresh[p] = {});
  for (const [id, xs] of Object.entries(byTrip)) {
    const t = trips[id], r = routes[t.route_id];
    for (const [pid, p] of Object.entries(PLACES)) {
      if (p.lines && !p.lines.includes(r.route_short_name.trim())) continue;
      if (/^Zajezdnia/i.test(t.trip_headsign)) continue;   // zjazdy do zajezdni
      const a = xs.find(x => sel[pid].has(x.stop_id)); if (!a) continue;
      const b = xs.find(x => lat[pid].has(x.stop_id) && +x.stop_sequence > +a.stop_sequence); if (!b) continue;
      const row = [a.departure_time.slice(0, 5), r.route_short_name.trim(), p.via(byId[a.stop_id], t, byId[b.stop_id], r.route_short_name.trim())];
      dates.forEach(date => { if (runs(t.service_id, date)) (fresh[pid][date] = fresh[pid][date] || []).push(row); });
    }
  }
  // jednoczesne odjazdy tej samej trasy łączymy w jeden wiersz ("131,911")
  Object.keys(PLACES).forEach(p => Object.keys(fresh[p]).forEach(date => {
    const m = new Map();
    fresh[p][date].forEach(r => { const k = r[0] + '|' + r[2]; if (m.has(k)) m.get(k)[1].push(r[1]); else m.set(k, [r[0], [r[1]], r[2]]); });
    fresh[p][date] = [...m.values()].map(r => [r[0], r[1].sort().join(','), r[2]]);
  }));
  // nowszy plik zastępuje cały dzień
  Object.keys(PLACES).forEach(p => Object.assign(dep[p], fresh[p]));
});

const isWeekday = d => { const g = new Date(d + 'T12:00:00').getDay(); return g >= 1 && g <= 5; };
const cmp = (x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]);
function periodsFor(place) {
  const groups = new Map(), all = Object.keys(dep[place]).sort().filter(isWeekday);
  all.forEach(d => {
    const rows = dep[place][d].sort(cmp), key = JSON.stringify(rows);
    if (!groups.has(key)) groups.set(key, { rows, dates: [] });
    groups.get(key).dates.push(d);
  });
  return [...groups.values()].map(g => {
    const from = g.dates[0], to = g.dates[g.dates.length - 1];
    const skip = all.filter(d => d >= from && d <= to && !g.dates.includes(d));
    return { from, to, skip, deps: { weekday: g.rows } };
  });
}

const file = path.join(__dirname, '..', 'app', 'data', 'schedule.js');
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
const S = ctx.window.SCHEDULE;
for (const place of Object.keys(PLACES)) {
  const ps = periodsFor(place);
  const old = S.places[place]; const keep = { name: old.name, kind: old.kind };
  if (old.favorites) keep.favorites = old.favorites;
  const feeds = DIRS.map(d => (/(\d{4}-\d\d-\d\d)$/.exec(path.basename(d)) || [])[1]).filter(Boolean);   // feed start dates (update.js names dirs mpk-YYYY-MM-DD)
  if (feeds.length) keep.feeds = feeds;
  S.places[place] = Object.assign(keep, { validTo: maxEnd, updatedAt: new Date().toISOString().slice(0, 10), periods: ps.map(p => (p.skip.length ? p : { from: p.from, to: p.to, deps: p.deps })) });
  console.log(place, ps.map(p => `${p.from}..${p.to}${p.skip.length ? ' skip ' + p.skip.length : ''}: ${p.deps.weekday.length}`));
}
S.meta.note = 'MPK: GTFS Otwartego Wroclawia. Pociagi KD i PolRegio: GTFS mkuran.pl. Tylko dni robocze.';
let js = JSON.stringify(S, null, 2).replace(/\[\s*("[^"\[\]]*"),\s*("[^"\[\]]*"),\s*("[^"\[\]]*")(?:,\s*("[^"\[\]]*"))?\s*\]/g, (m, a, b, c, d) => '[' + [a, b, c, d].filter(Boolean).join(', ') + ']');
if (process.env.DRY) { fs.writeFileSync(process.env.DRY, JSON.stringify(S)); process.exit(0); }
fs.writeFileSync(file, '// Rozkład jazdy (format opisany w README). Pociągi: tools/gen-trains.js, MPK: tools/gen-mpk.js.\nwindow.SCHEDULE = ' + js + ';\n');
