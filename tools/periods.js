// Shared by gen-mpk.js and gen-trains.js: turns departures per date into compact "periods".
//   byDate:   { 'YYYY-MM-DD': [[time, lines, via, ...], ...] }  (dates without service are simply absent)
//   coverage: { from, to } = the dates the source feed really covers; dates in it without departures are skipped explicitly
// One period holds ONE day type (weekday | saturday | sunday). Dates of that type inside [from, to] that have
// different departures (holidays, gaps) are listed in `skip`, so the app never shows a wrong timetable for them.
const typeOf = d => { const g = new Date(d + 'T12:00:00Z').getUTCDay(); return g === 0 ? 'sunday' : g === 6 ? 'saturday' : 'weekday'; };

function datesBetween(from, to) {
  const out = []; for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

function buildPeriods(byDate, cmp, coverage) {
  const keys = Object.keys(byDate).sort();
  if (!keys.length) return [];
  const from = coverage && coverage.from && coverage.from < keys[0] ? coverage.from : keys[0];
  const to = coverage && coverage.to && coverage.to > keys[keys.length - 1] ? coverage.to : keys[keys.length - 1];
  const calendar = datesBetween(from, to), out = [];
  for (const type of ['weekday', 'saturday', 'sunday']) {
    const all = calendar.filter(d => typeOf(d) === type), groups = new Map();
    all.forEach(d => {
      const rows = (byDate[d] || []).slice().sort(cmp);
      if (!rows.length) return;   // no service that day: no group, but the date lands in `skip` of the others
      const key = JSON.stringify(rows);
      if (!groups.has(key)) groups.set(key, { rows, dates: [] });
      groups.get(key).dates.push(d);
    });
    for (const g of groups.values()) {
      const f = g.dates[0], t = g.dates[g.dates.length - 1];
      const skip = all.filter(d => d >= f && d <= t && !g.dates.includes(d));
      const p = { from: f, to: t }; if (skip.length) p.skip = skip; p.deps = { [type]: g.rows };
      out.push(p);
    }
  }
  return out;
}
module.exports = { buildPeriods, typeOf };
