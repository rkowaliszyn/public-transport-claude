// Daily schedule health check (run by .github/workflows/deploy.yml after the refresh).
// Exit 0 = healthy (warnings allowed), exit 1 = something is broken and needs a fix.
//   TODAY=YYYY-MM-DD   override "today" (testing)
//   CHECK_ONLINE=1     also verify against the live Open Wroclaw file list (needs network)
// Rules mirror the Status tab in app/app.js.
const fs = require('fs'), vm = require('vm'), path = require('path');
const { LIST, mpkFeeds } = require('./feeds');

const today = process.env.TODAY || new Date().toISOString().slice(0, 10);
const WARN_DAYS = 3, STALE_DAYS = 3;
const file = path.join(__dirname, '..', 'app', 'data', 'schedule.js');
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
const S = ctx.window.SCHEDULE;

const diff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const { typeOf } = require('./periods');
const dayType = typeOf(today);   // weekday | saturday | sunday
function depsFor(p, date) {   // same logic as depsFor() in app.js: a period without this day type is not a match
  const t = typeOf(date);
  for (const q of p.periods || []) if (q.from <= date && date <= q.to && !(q.skip || []).includes(date) && q.deps && q.deps[t]) return q.deps[t];
  return p.periods ? null : p.deps && p.deps[t];
}

const problems = [];   // { level: 'error' | 'warning', msg }
const add = (level, msg) => problems.push({ level, msg });
const groups = { MPK: 'bus', PKP: 'train' };

for (const [label, kind] of Object.entries(groups)) {
  const ids = Object.keys(S.places || {}).filter(id => S.places[id].kind === kind);
  if (!ids.length) { add('error', `${label}: no places in the schedule`); continue; }
  for (const id of ids) {
    const p = S.places[id];
    if (!p.validTo) { add('error', `${label}/${id}: missing validTo`); continue; }
    const left = diff(p.validTo, today);
    if (left < 0) add('error', `${label}/${id}: schedule expired on ${p.validTo}`);
    else {
      if (left <= WARN_DAYS) add('warning', `${label}/${id}: schedule ends ${p.validTo} (${left} day(s) left); waiting for the next upstream feed`);
      if (!((depsFor(p, today) || []).length)) add('warning', `${label}/${id}: no ${dayType} departures today (${today}); holiday or data gap`);
    }
    if (!p.updatedAt) add('error', `${label}/${id}: missing updatedAt`);
    else if (diff(today, p.updatedAt) > STALE_DAYS) add('error', `${label}/${id}: data not refreshed for ${diff(today, p.updatedAt)} days (updatedAt ${p.updatedAt})`);
    if (!(p.periods || []).length && !p.deps) add('error', `${label}/${id}: no departures at all`);
  }
}

async function online() {
  const files = await (await fetch(LIST)).json();
  const feeds = mpkFeeds(files);
  if (!feeds.length) return add('error', 'MPK: no GTFS feeds found in the live file list (file naming may have changed)');
  const newest = feeds[feeds.length - 1].from;
  for (const id of Object.keys(S.places).filter(i => S.places[i].kind === 'bus')) {
    const used = S.places[id].feeds;
    if (!used) add('warning', `MPK/${id}: data has no "feeds" field yet (regenerate with tools/update.js)`);
    else if (!used.includes(newest)) add('error', `MPK/${id}: newest published feed ${newest} is not in the data (uses ${used.join(', ')})`);
  }
  console.log(`newest published MPK feed: ${newest}`);
}

(async () => {
  if (process.env.CHECK_ONLINE === '1') { try { await online(); } catch (e) { add('warning', `online check failed: ${e.message}`); } }
  const gh = !!process.env.GITHUB_ACTIONS;
  for (const p of problems) console.log(gh ? `::${p.level}::${p.msg}` : `${p.level.toUpperCase()}: ${p.msg}`);
  const errors = problems.filter(p => p.level === 'error');
  const summary = `Schedule health (${today}): ${errors.length ? 'FAILED' : 'ok'}; ${errors.length} error(s), ${problems.length - errors.length} warning(s)`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${summary}\n` + problems.map(p => `- **${p.level}**: ${p.msg}`).join('\n') + '\n');
  process.exit(errors.length ? 1 : 0);
})();
