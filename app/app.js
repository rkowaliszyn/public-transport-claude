'use strict';

// ---------- konfiguracja (domyślne czasy dojścia/dojazdu w minutach) ----------
var PLACES = {
  'mpk-psie-pole': { dir: 'work', kind: 'bus',   label: 'Dom ↔ przystanek MPK Psie Pole',       walk: 7,  bike: 4 },
  'pkp-psie-pole': { dir: 'work', kind: 'train', label: 'Dom ↔ peron PKP Psie Pole',            walk: 13, bike: 7 },
  'mpk-jp2':       { dir: 'home', kind: 'bus',   label: 'Biuro ↔ przystanek MPK Jana Pawła II', walk: 7,  bike: null },
  'pkp-szczepin':  { dir: 'home', kind: 'train', label: 'Biuro ↔ peron PKP Szczepin',           walk: 23, bike: 9 }
};
var BUF = { work: { walk: 4, bike: 5 }, home: { walk: 4, bike: 5 } };
var DIRS = { work: 'Do biura', home: 'Do domu' };
var MODES = { train: 'Pociągiem', bus: 'Autobus / tramwaj', both: 'Oba' };
var ICON = { walk: '🚶', bike: '🚴', bus: '🚌', train: '🚆' };

// ---------- magazyn (localStorage, odporny na brak) ----------
function load(k, def) { try { var v = localStorage.getItem('pt.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } }
function save(k, v) { try { localStorage.setItem('pt.' + k, JSON.stringify(v)); } catch (e) {} }
function drop(k) { try { localStorage.removeItem('pt.' + k); } catch (e) {} }

var settings = load('settings', {});            // { 'mpk-psie-pole.walk': 10, 'buf.work.walk': 6, ... }
var how = load('how', 'walk');
var ov = {};                                    // zmiany "tylko na ten raz"

function placeTime(id, h) { var k = id + '.' + h; return settings[k] != null ? settings[k] : PLACES[id][h]; }
function bufTime(dir, h) { var k = 'buf.' + dir + '.' + h; return settings[k] != null ? settings[k] : BUF[dir][h]; }

// ---------- rozkład: wbudowany lub nadpisany z telefonu ----------
function getSchedule() {
  var o = load('schedule', null);
  return o ? { s: o, custom: true } : { s: window.SCHEDULE, custom: false };
}

// ---------- czas ----------
function qs(name) { var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search); return m ? decodeURIComponent(m[1]) : null; }
function toMin(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
function nowMin() { var o = qs('now'); if (o) return toMin(o); var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function dayType() {
  var o = qs('day'); if (o) return o;
  var g = new Date().getDay(); return g === 0 ? 'sunday' : g === 6 ? 'saturday' : 'weekday';
}
function localDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function todayStr() { return qs('date') || localDate(new Date()); }
// Departures of a place for a day: periods first (from/to/skip/deps; each period holds one day type), then plain deps.
// A period that has no timetable for the requested day type is not a match: keep searching.
function depsFor(pl, day, date) {
  var ps = pl.periods || [];
  for (var i = 0; i < ps.length; i++) {
    var p = ps[i];
    if (p.from <= date && date <= p.to && !(p.skip && p.skip.indexOf(date) >= 0) && p.deps && p.deps[day]) return p.deps[day];
  }
  return pl.periods ? null : pl.deps && pl.deps[day];
}
// Ile dni zostało do końca ważności (0 = ostatni dzień); null gdy brak daty.
function dayDiff(x, y) {   // whole days from date y to date x (both 'YYYY-MM-DD')
  var a = x.split('-'), b = y.split('-');
  return Math.round((Date.UTC(+a[0], a[1] - 1, +a[2]) - Date.UTC(+b[0], b[1] - 1, +b[2])) / 86400000);
}
function daysLeft(validTo, date) { return validTo ? dayDiff(validTo, date) : null; }
var WARN_DAYS = 3;
function expiryNote(name, validTo, date) {
  var n = daysLeft(validTo, date);
  if (n == null || n < 0 || n > WARN_DAYS) return null;
  return '⚠️ ' + name + ': rozkład kończy się ' + validTo + (n === 0 ? ' (dziś ostatni dzień)' : n === 1 ? ' (jutro)' : ' (za ' + n + ' dni)') + '. Nowy wczyta się sam, gdy telefon ma internet.';
}
var DAYPL = { weekday: 'dni robocze', saturday: 'sobotę', sunday: 'niedzielę' };

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

// ---------- wspólne kawałki UI ----------
function crumbs(parts) {
  return '<div class="crumbs">' + parts.map(function (p) { return p.href ? '<a href="' + p.href + '">' + esc(p.t) + '</a>' : '<b>' + esc(p.t) + '</b>'; }).join(' <i>/</i> ') + '</div>';
}
function seg(items, cur) {
  return '<div class="seg">' + items.map(function (i) { return '<a href="' + i.href + '"' + (i.k === cur ? ' class="on"' : '') + '>' + i.t + '</a>'; }).join('') + '</div>';
}
function stepper(key, val) {
  return '<div class="stepper"><button data-s="' + key + '" data-d="-1">−</button><output>' + val + ' min</output><button data-s="' + key + '" data-d="1">+</button></div>';
}
function chips(lines, kind, favs) { return lines.map(function (l) { var f = favs && favs.indexOf(l) >= 0; return '<span class="chip ' + kind + (f ? ' fav' : '') + '">' + (f ? '★ ' : '') + esc(l) + '</span>'; }).join(''); }

// Train operator badge. Source: 4th element of a departure ("KD" or "PR"), written by tools/gen-trains.js.
var OPS = { KD: { cls: 'kd', t: 'KD', full: 'Koleje Dolnośląskie' }, PR: { cls: 'regio', t: 'REGIO', full: 'PolRegio (REGIO)' } };
function opBadge(op) { var o = OPS[op]; return o ? '<span class="op ' + o.cls + '">' + o.t + '</span>' : ''; }
function rowKey(x) { return x.id + '|' + x.t + '|' + x.lines.join(','); }
function hmw(m) { return hm(((m % 1440) + 1440) % 1440); }   // wrap past midnight
// Settings shared by all routes (tab "Wspólne"). Stored in the same 'pt.settings' object under 'wake' / 'snooze'.
var COMMON = {
  wake:   { def: 10, label: 'Od budzika do windy', hint: 'minuty od dzwonka do wyjścia z domu' },
  snooze: { def: 5,  label: 'Drzemka',             hint: 'jedna drzemka, wliczona w godzinę budzika' }
};
function commonTime(k) { var v = settings[k]; return typeof v === 'number' ? v : COMMON[k].def; }
function wakeMin() { return commonTime('wake'); }
function snoozeMin() { return commonTime('snooze'); }
// Alarm time (minutes since midnight) for leaving at `go`: leave − alarm-to-elevator − one snooze.
function alarmAt(go) { return go - wakeMin() - snoozeMin(); }
var detailKey = null;

// ---------- freshness probe: did THIS open get its files from the network? ----------
// build.json is written by the deploy workflow (sha, builtAt, health of the server-side check). The service worker
// stamps every response with x-source / x-fetched-at, so we know if it came from the network or the offline cache.
var build = { state: 'checking', at: null, info: null };   // state: checking | online | offline | unknown
var lastProbe = 0;
function probeBuild() {
  if (typeof fetch !== 'function') { build = { state: 'unknown' }; return; }
  lastProbe = Date.now();
  fetch('build.json', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var src = r.headers.get('x-source'), at = r.headers.get('x-fetched-at');
    return r.json().then(function (j) {
      build = src === 'cache' ? { state: 'offline', at: at || null, info: j } : { state: 'online', at: at || new Date().toISOString(), info: j };
    });
  }).catch(function () { build = { state: 'unknown', at: null, info: null }; })
    .then(function () { var h = location.hash || '#/'; if (h === '#/' || /^#\/(plan|status)/.test(h)) render(); });
}
function fmtAt(iso) {   // "dziś 05:47" or "15.12 05:47" (device local time)
  var d = new Date(iso); if (!iso || isNaN(d)) return null;
  var t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return localDate(d) === localDate(new Date()) ? 'dziś ' + t : String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + t;
}
// One verdict for the badge: green only if rules are ok AND this open fetched from the network AND the server's
// own health check passed AND the data was generated today/yesterday.
function trustInfo() {
  var sch = getSchedule(), s = sch.s, today = todayStr(), worst = 'ok', msg = null, updated = null;
  ['bus', 'train'].forEach(function (k) {
    var r = sourceStatus(s, k, today);
    if (RANK[r.level] > RANK[worst]) { worst = r.level; msg = r.msgs[0]; }
    if (r.updated && (!updated || r.updated < updated)) updated = r.updated;
  });
  if (sch.custom) return { level: 'warn', text: '⚠️ Ręcznie wczytany rozkład', sub: 'Wbudowany jest ignorowany (Rozkłady → Wróć do wbudowanego).' };
  if (worst === 'bad') return { level: 'bad', text: '❌ Rozkłady nieaktualne', sub: msg };
  if (build.state === 'checking') return { level: 'wait', text: 'Sprawdzam aktualność…' };
  var got = fmtAt(build.at);
  if (build.state === 'offline') return { level: 'warn', text: '⚠️ Offline: nie mogę potwierdzić aktualności', sub: 'Dane z ostatniego pobrania' + (got ? ' (' + got + ')' : '') + (updated ? ', wygenerowane ' + updated : '') + '.' };
  if (build.state === 'unknown') return { level: 'warn', text: '⚠️ Nie mogę potwierdzić aktualności', sub: 'Brak informacji o wersji z serwera.' };
  if (worst === 'warn') return { level: 'warn', text: '⚠️ Uwaga', sub: msg };
  var hl = build.info && build.info.health;
  if (hl !== 'success') return { level: 'warn', text: '⚠️ Serwer nie potwierdził kontroli rozkładów', sub: 'Ostatnia kontrola: ' + (hl || 'brak danych') + '.' };
  if (!updated || dayDiff(today, updated) > 1) return { level: 'warn', text: '⚠️ Dane z ' + (updated || '?'), sub: 'Nie są z dzisiaj ani z wczoraj.' };
  return { level: 'ok', text: '✅ Rozkłady aktualne', sub: 'Pobrano ' + (got || '?') + ' · dane z ' + updated };
}
function trustBadge() {
  var t = trustInfo();
  return '<a class="trust ' + t.level + '" href="#/status"><b>' + esc(t.text) + '</b>' + (t.sub ? '<small>' + esc(t.sub) + '</small>' : '') + '</a>';
}

// ---------- pre-departure checklist ----------
// Ticks are stored per day and per direction (pt.check = { date, work: [ids], home: [ids] }) and reset on a new day.
var CHECKLIST = [
  { id: 'deo', ico: '🧴', t: 'Anty-smród' }, { id: 'laptop', ico: '💻', t: 'Laptop' }, { id: 'mouse', ico: '🖱️', t: 'Mysz' },
  { id: 'kbd', ico: '⌨️', t: 'Klawiatura' }, { id: 'food', ico: '🍱', t: 'Jedzenie' }, { id: 'glasses', ico: '👓', t: 'Okulary' },
  { id: 'tissues', ico: '🤧', t: 'Chusteczki' }
];
function checkState() {
  var s = load('check', null), t = todayStr();
  return s && s.date === t ? { date: t, work: s.work || [], home: s.home || [] } : { date: t, work: [], home: [] };
}
function checkCard(dir) {
  var done = checkState()[dir], n = done.length, all = n === CHECKLIST.length;
  return '<div class="card check' + (all ? ' done' : '') + '"><div class="check-head"><b>' + (all ? '✅ Wszystko spakowane' : '🎒 Przed wyjściem') + '</b><span>' + n + '/' + CHECKLIST.length + '</span></div>' +
    CHECKLIST.map(function (it) {
      var on = done.indexOf(it.id) >= 0;
      return '<a class="check-item' + (on ? ' on' : '') + '" data-c="' + it.id + '"><span class="box">' + (on ? '✓' : '') + '</span><span class="ico">' + it.ico + '</span>' + esc(it.t) + '</a>';
    }).join('') + (n ? '<a class="check-reset" id="checkreset">Wyczyść</a>' : '') + '</div>';
}

// ---------- widoki ----------
function viewDir() {
  var last = load('last', null);
  return '<header><div class="step">Krok 1 z 2</div><h1>Dokąd jedziesz?</h1></header>' + trustBadge() +
    '<div class="big-choice">' +
    '<a class="choice row" href="#/mode/work"><span class="ico">🏢</span><span><b>Do biura</b><br><small>z domu</small></span></a>' +
    '<a class="choice row" href="#/mode/home"><span class="ico">🏠</span><span><b>Do domu</b><br><small>z biura</small></span></a></div>' +
    (last ? '<p class="note">Ostatnio: ' + DIRS[last.dir] + ' · ' + MODES[last.mode] + ' — <a href="#/plan/' + last.dir + '/' + last.mode + '" style="color:var(--accent)">od razu pokaż →</a></p>' : '');
}

function viewMode(dir) {
  return crumbs([{ t: 'Plan', href: '#/' }, { t: DIRS[dir] }]) +
    '<header><div class="step">Krok 2 z 2</div><h1>Czym jedziesz?</h1></header><div class="big-choice">' +
    [['train', '🚆', 'Pociągiem', 'dojście na peron'], ['bus', '🚌', 'Autobus / tramwaj', 'dojście na przystanek'], ['both', '🔀', 'Oba', 'wszystko na jednej liście, co wcześniej']]
      .map(function (m) { return '<a class="choice row" href="#/plan/' + dir + '/' + m[0] + '"><span class="ico">' + m[1] + '</span><span><b>' + m[2] + '</b><br><small>' + m[3] + '</small></span></a>'; }).join('') + '</div>';
}

var sheetOpen = false;
var pendingScroll = false;   // scroll the full timetable to the "teraz" line once after navigating
var DATE_RE = /^\d{4}-\d\d-\d\d$/;
var WDAY = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
var WSHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So'];
function validScope(s) { return s === 'now' || s === 'all' || s === 'tomorrow' || DATE_RE.test(s || ''); }
function isDayScope(s) { return s !== 'now' && s !== 'all'; }   // a whole other day: no "now", no minutes-left
function addDays(date, n) { var d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return localDate(d); }
function typeOfDate(date) { var g = new Date(date + 'T12:00:00').getDay(); return g === 0 ? 'sunday' : g === 6 ? 'saturday' : 'weekday'; }
// Which date and day type a scope shows. 'tomorrow' = next calendar day; a YYYY-MM-DD scope = that exact day (any weekday).
function scopeDate(scope) {
  var t = todayStr();
  if (!isDayScope(scope)) return { date: t, day: dayType(), label: null };
  var date = DATE_RE.test(scope) ? scope : addDays(t, 1), diff = dayDiff(date, t), name = WDAY[new Date(date + 'T12:00:00').getDay()];
  return { date: date, day: typeOfDate(date), label: (diff === 1 ? 'jutro' : diff === 0 ? 'dziś' : name) + ' ' + date + (diff === 1 ? ' (' + name + ')' : '') };
}

function computeRows(dir, mode, scope) {
  scope = scope || 'now';
  var sch = getSchedule().s, tg = scopeDate(scope), day = tg.day, date = tg.date, now = nowMin(), rows = [], notes = [];
  Object.keys(PLACES).forEach(function (id) {
    var p = PLACES[id];
    if (p.dir !== dir || (mode !== 'both' && p.kind !== mode)) return;
    var acc = ov['acc.' + id] != null ? ov['acc.' + id] : placeTime(id, how);
    if (acc == null) { notes.push(ICON.bike + ' ' + (sch.places[id] ? sch.places[id].name : id) + ': rower niedostępny, tylko pieszo.'); return; }
    var buf = ov.buf != null ? ov.buf : bufTime(dir, how);
    var pl = sch.places && sch.places[id], deps = pl && depsFor(pl, day, date);
    if (pl && pl.validTo && date > pl.validTo) { notes.push(pl.name + ': rozkład wygasł ' + pl.validTo + '. Wczytaj nowy.'); return; }
    var en = pl && expiryNote(pl.name, pl.validTo, todayStr()); if (en) notes.push(en);
    if (!deps || !deps.length) { notes.push((pl ? pl.name : id) + ': brak rozkładu na ' + (isDayScope(scope) ? tg.label : (DAYPL[day] || day)) + '.'); return; }
    deps.forEach(function (d) {
      var go = toMin(d[0]) - acc - buf;
      if (scope === 'now' && go < now) return;   // 'all' keeps past departures (dimmed), 'tomorrow' has no "now"
      rows.push({ id: id, kind: p.kind, name: pl.name, t: d[0], op: d[3] || null, lines: String(d[1]).split(','), favs: pl.favorites || [], via: d[2] || pl.name, acc: acc, buf: buf, go: go, alarm: alarmAt(go), left: isDayScope(scope) ? null : go - now, past: scope === 'all' && go < now });
    });
  });
  rows.sort(function (a, b) { return a.go - b.go; });
  return { rows: rows, notes: notes };
}

// One list row. In the full timetable the left cell shows the leave time instead of minutes-left.
// Strip with the days after tomorrow (any weekday): pick any day to see its timetable.
function dayStrip(prefix, scope) {
  var t = todayStr(), h = '<div class="days">';
  for (var i = 2; i <= 8; i++) {
    var date = addDays(t, i), g = new Date(date + 'T12:00:00').getDay();
    h += '<a class="day' + (scope === date ? ' on' : '') + (g === 0 || g === 6 ? ' we' : '') + '" href="' + prefix + date + '">' + WSHORT[g] + '<small>' + date.slice(8) + '.' + date.slice(5, 7) + '</small></a>';
  }
  return h + '</div>';
}

function rowHtml(x, full) {
  return '<div class="row-item tap' + (x.past ? ' past' : '') + '" data-k="' + esc(rowKey(x)) + '"><div class="in">' +
    (full ? hm(x.go) + '<small>wyjście</small>' : x.left + '<small>min</small>') + '</div><div class="meta"><b>' + chips(x.lines, x.kind, x.favs) + opBadge(x.op) + '</b> ' + esc(x.via) +
    '<br>' + ICON[how] + (full ? '' : ' wyjście ' + hm(x.go) + ' ·') + ' ⏰ ' + hmw(x.alarm) + '</div><div class="t"><b>' + x.t + '</b>odjazd</div></div>';
}

function viewPlan(dir, mode, scope) {
  scope = validScope(scope) ? scope : 'now';
  save('last', { dir: dir, mode: mode });
  var c = computeRows(dir, mode, scope), rows = c.rows, r = rows[0], tg = scopeDate('tomorrow'), sfx = scope === 'now' ? '' : '/' + scope;
  var accLabel = how === 'bike' ? 'Dojazd' : 'Dojście';
  var base = '#/plan/' + dir + '/';
  var h = crumbs([{ t: 'Plan', href: '#/' }, { t: DIRS[dir], href: '#/mode/' + dir }, { t: MODES[mode] }]) +
    seg([{ k: 'train', t: '🚆 Pociąg', href: base + 'train' + sfx }, { k: 'bus', t: '🚌 MPK', href: base + 'bus' + sfx }, { k: 'both', t: '🔀 Oba', href: base + 'both' + sfx }], mode) +
    seg([{ k: 'now', t: 'Od teraz', href: base + mode }, { k: 'all', t: 'Cały dzień', href: base + mode + '/all' }, { k: 'tomorrow', t: 'Jutro', href: base + mode + '/tomorrow' }], scope) + (scope === 'now' ? '' : dayStrip(base + mode + '/', scope)) +
    '<div class="seg" id="how"><a data-h="walk" class="' + (how === 'walk' ? 'on' : '') + '">🚶 Pieszo</a><a data-h="bike" class="' + (how === 'bike' ? 'on' : '') + '">🚴 Rowerem</a></div>';
  var nm = nowMin(), sel = null;
  h += '<p class="note" style="margin-top:10px">' + DIRS[dir] + ' · ' + (isDayScope(scope) ? scopeDate(scope).label : scope === 'all' ? 'cały dzień · teraz ' + hm(nm) : 'teraz ' + hm(nm)) + '</p>' + trustBadge();
  c.notes.forEach(function (n) { h += '<div class="warn">' + esc(n) + '</div>'; });
  rows.forEach(function (x) { if (rowKey(x) === detailKey) sel = x; });
  if (!sel) detailKey = null;
  var foot = '<p class="note">Dotknij połączenia, aby zobaczyć szczegóły i godzinę budzika.</p><p class="note">' + (getSchedule().custom ? 'Rozkład wczytany ręcznie.' : 'Rozkład wbudowany.') + ' Działa offline.</p>';

  if (scope !== 'now') {   // full timetable (today, past dimmed) or next working day
    if (!rows.length) return h + '<div class="empty">Brak odjazdów w rozkładzie.<br><small>Wczytaj aktualny rozkład w zakładce Rozkłady.</small></div>';
    h += '<h2>Cały rozkład (' + rows.length + ')</h2><div class="list-head"><span>Wyjście</span><span>Linia · skąd</span><span>Odjazd</span></div>';
    var shownNow = isDayScope(scope);
    rows.forEach(function (x) {
      if (!shownNow && !x.past) { h += '<div class="nowline" id="nowline">▼ teraz ' + hm(nm) + '</div>'; shownNow = true; }
      h += rowHtml(x, true);
    });
    if (!shownNow) h += '<div class="nowline" id="nowline">▲ teraz ' + hm(nm) + ' · wszystkie odjazdy dzisiaj już minęły</div>';
    return h + foot + detailSheet(sel, scope);
  }
  if (!r) {
    return h + '<div class="empty">Brak kolejnych odjazdów dzisiaj.<br><small>Sprawdź plan na ' + esc(tg.label) + ' albo cały dzień.</small>' +
      '<a class="btn" href="' + base + mode + '/tomorrow">Pokaż: jutro</a>' +
      '<a class="btn ghost" href="' + base + mode + '/all">Pokaż cały dzień</a></div>';
  }
  h += '<div class="hero tap' + (r.left <= 3 ? ' urgent' : '') + '" data-k="' + esc(rowKey(r)) + '"><div class="label">Wyjdź za</div>' +
    (r.left === 0 ? '<div class="count" style="font-size:56px">teraz!</div>' : '<div class="count">' + r.left + '<span>min</span></div>') +
    '<div class="at">o <b>' + hm(r.go) + '</b></div>' +
    '<div class="alarm-line">⏰ budzik <b>' + hmw(r.alarm) + '</b>' + (r.alarm < nm ? ' <small>(już minął)</small>' : '') + '</div>' +
    '<div class="route"><div class="step-pill">' + ICON[how] + ' ' + accLabel + '<b>' + r.acc + ' min</b></div><span class="arrow">→</span>' +
    '<div class="step-pill">' + ICON[r.kind] + ' ' + esc(r.via) + '<b>' + chips(r.lines, r.kind, r.favs) + opBadge(r.op) + ' ' + r.t + '</b></div></div>' +
    '<div class="note">Na miejscu o ' + hm(r.go + r.acc) + ' · zapas ' + r.buf + ' min · odjazd ' + r.t + '</div></div>' +
    '<a class="adjust" id="adj"><span>' + ICON[how] + ' ' + accLabel + ' <b>' + r.acc + ' min</b> · zapas <b>+' + r.buf + ' min</b></span><span style="color:var(--accent)">Zmień dla tego razu</span></a>' + checkCard(dir);
  if (rows.length > 1) {
    h += '<h2>Kolejne odjazdy (' + (rows.length - 1) + ')</h2><div class="list-head"><span>Wyjdź za</span><span>Linia · skąd</span><span>Odjazd</span></div>' +
      rows.slice(1).map(function (x) { return rowHtml(x, false); }).join('');
  }
  h += foot;
  h += '<div class="sheet-bg' + (sheetOpen ? ' open' : '') + '" id="sheet"><div class="sheet"><h3>Dla tego wyjścia</h3><p class="note" style="margin:0 0 8px">Nie zmienia ustawień domyślnych.</p>' +
    '<div class="field"><div class="name">' + ICON[how] + ' ' + accLabel + '<small>' + esc(r.name) + '</small></div>' + stepper('ov.acc.' + r.id, r.acc) + '</div>' +
    '<div class="field"><div class="name">Zapas<small>domyślnie ' + bufTime(dir, how) + ' min</small></div>' + stepper('ov.buf', r.buf) + '</div>' +
    '<a class="btn" id="done">Gotowe</a></div></div>';
  return h + detailSheet(sel, scope);
}

// Compact connection popup + the time to set the alarm for.
function detailSheet(x, scope) {
  var h = '<div class="sheet-bg' + (x ? ' open' : '') + '" id="dsheet">';
  if (x) {
    var wake = wakeMin(), snz = snoozeMin(), alarm = x.alarm, nm = nowMin(), op = OPS[x.op];
    h += '<div class="sheet"><h3>' + chips(x.lines, x.kind, x.favs) + opBadge(x.op) + ' ' + esc(x.via) + '</h3>' +
      '<div class="kv"><span>Odjazd</span><b>' + x.t + '</b></div>' +
      '<div class="kv"><span>Wyjdź o</span><b>' + hm(x.go) + ' <small>(' + (x.left == null ? scopeDate(scope).label : x.left < 0 ? 'już minęło' : 'za ' + x.left + ' min') + ')</small></b></div>' +
      '<div class="kv"><span>' + (how === 'bike' ? 'Dojazd' : 'Dojście') + ' + zapas</span><b>' + x.acc + ' + ' + x.buf + ' min</b></div>' +
      '<div class="kv"><span>Na miejscu o</span><b>' + hm(x.go + x.acc) + '</b></div>' +
      '<div class="kv"><span>Skąd</span><b>' + esc(x.name) + '</b></div>' +
      (x.kind === 'train' ? '<div class="kv"><span>Przewoźnik</span><b>' + (op ? esc(op.full) : 'brak danych') + '</b></div>' : '') +
      '<div class="alarm"><div class="label">⏰ Ustaw budzik na</div><div class="at">' + hmw(alarm) + '</div>' +
      '<small>dzwonek ' + hmw(alarm) + ' → drzemka ' + snz + ' min → wstajesz ' + hmw(alarm + snz) + ' → winda ' + hm(x.go) + (x.left != null && alarm < nm ? ' · ten czas już minął' : '') + '</small>' +
      '<small class="alt">bez drzemki: ' + hmw(x.go - wake) + ' (od budzika do windy ' + wake + ' min)</small></div>' +
      '<a class="btn" id="dclose">Zamknij</a></div>';
  }
  return h + '</div>';
}

// ---------- status: can I trust the schedule? ----------
var STALE_WARN = 3, STALE_BAD = 7;   // days since the data was generated
var RANK = { ok: 0, warn: 1, bad: 2 };
function sourceStatus(s, kind, today) {
  var r = { level: 'ok', msgs: [], validTo: null, updated: null, from: null, ids: [] };
  function raise(l, m) { r.msgs.push(m); if (RANK[l] > RANK[r.level]) r.level = l; }
  Object.keys(s.places || {}).forEach(function (id) {
    var p = s.places[id]; if (p.kind !== kind) return;
    r.ids.push(id);
    if (p.validTo && (!r.validTo || p.validTo < r.validTo)) r.validTo = p.validTo;
    if (p.updatedAt && (!r.updated || p.updatedAt < r.updated)) r.updated = p.updatedAt;
    (p.periods || []).forEach(function (q) { if (!r.from || q.from < r.from) r.from = q.from; });
  });
  if (!r.ids.length) { raise('bad', 'Brak danych tego źródła w rozkładzie.'); return r; }
  var left = daysLeft(r.validTo, today);
  if (left == null) raise('warn', 'Brak daty ważności w danych.');
  else if (left < 0) raise('bad', 'Rozkład wygasł ' + r.validTo + '.');
  else if (left <= WARN_DAYS) raise('warn', 'Rozkład kończy się ' + r.validTo + (left === 0 ? ' (dziś)' : ' (za ' + left + ' dni)') + '.');
  if (left != null && left >= 0) {
    r.ids.forEach(function (id) { var d = depsFor(s.places[id], dayType(), today); if (!d || !d.length) raise('warn', s.places[id].name + ': brak odjazdów na dziś (święto lub luka w danych).'); });
  }
  if (!r.updated) raise('warn', 'Brak daty ostatniej aktualizacji w danych.');
  else {
    var age = dayDiff(today, r.updated);
    if (age > STALE_BAD) raise('bad', 'Dane nie były odświeżane od ' + age + ' dni. Codzienne odświeżanie nie działa.');
    else if (age > STALE_WARN) raise('warn', 'Dane nie były odświeżane od ' + age + ' dni.');
  }
  return r;
}
var LVL = { ok: ['✅', 'Aktualny'], warn: ['⚠️', 'Uwaga'], bad: ['❌', 'Nieaktualny'] };
function viewStatus() {
  var sch = getSchedule(), s = sch.s, today = todayStr();
  var srcs = [['MPK (autobusy, tramwaje)', 'bus'], ['PKP (pociągi KD i REGIO)', 'train']].map(function (x) { return { t: x[0], r: sourceStatus(s, x[1], today) }; });
  var worst = 'ok'; srcs.forEach(function (x) { if (RANK[x.r.level] > RANK[worst]) worst = x.r.level; });
  if (sch.custom && worst === 'ok') worst = 'warn';
  var h = '<header><h1>Status rozkładów</h1></header><div class="verdict ' + worst + '"><span>' + LVL[worst][0] + '</span><b>' +
    (worst === 'ok' ? 'Rozkłady są aktualne' : worst === 'warn' ? 'Sprawdź uwagi poniżej' : 'Nie ufaj planowi — dane są nieaktualne') + '</b></div>';
  if (sch.custom) h += '<div class="warn">Używasz ręcznie wczytanego rozkładu. Wbudowany (odświeżany codziennie) jest ignorowany. Wejdź w Rozkłady → „Wróć do wbudowanego”.</div>';
  var bi = build.info || {}, got = fmtAt(build.at);
  h += '<h2>Ta aplikacja na telefonie</h2><div class="card status"><div class="kv"><span>Ostatnie pobranie z serwera</span><b>' + (got || 'brak danych') + '</b></div>' +
    '<div class="kv"><span>Tym razem</span><b>' + (build.state === 'online' ? 'z internetu' : build.state === 'offline' ? 'z pamięci offline' : build.state === 'checking' ? 'sprawdzam…' : 'nieznane') + '</b></div>' +
    '<div class="kv"><span>Wersja kodu</span><b>' + esc(bi.sha || '?') + (bi.builtAt && fmtAt(bi.builtAt) ? ' <small>(zbudowana ' + fmtAt(bi.builtAt) + ')</small>' : '') + '</b></div>' +
    '<div class="kv"><span>Kontrola na serwerze</span><b>' + (bi.health === 'success' ? 'OK' : bi.health ? 'błąd (' + esc(bi.health) + ')' : 'brak danych') + '</b></div></div>';
  srcs.forEach(function (x) {
    var r = x.r;
    h += '<h2>' + esc(x.t) + '</h2><div class="card status ' + r.level + '"><div class="lvl">' + LVL[r.level][0] + ' <b>' + LVL[r.level][1] + '</b></div>' +
      '<div class="kv"><span>Ostatnia aktualizacja</span><b>' + (r.updated || 'brak danych') + '</b></div>' +
      '<div class="kv"><span>Ważny od</span><b>' + (r.from || '?') + '</b></div>' +
      '<div class="kv"><span>Ważny do</span><b>' + (r.validTo || 'brak daty') + '</b></div>' +
      r.msgs.map(function (m) { return '<div class="msg">' + esc(m) + '</div>'; }).join('') + '</div>';
  });
  return h + '<p class="note">Dziś: ' + today + '. Serwer odświeża rozkłady raz dziennie (ok. 04:17) i sprawdza je własną kontrolą. Telefon pobiera je sam, gdy otworzysz apkę z internetem. „Ostatnia aktualizacja” to data wygenerowania danych, nie data publikacji przez MPK/PKP.</p>';
}

function viewSettings(dir) {
  var h = seg([{ k: 'work', t: '🏠 → 🏢 Do biura', href: '#/settings/work' }, { k: 'home', t: '🏢 → 🏠 Do domu', href: '#/settings/home' }], dir).replace('class="seg"', 'class="seg" style="margin-bottom:24px"');
  h += '<div class="card">';
  Object.keys(PLACES).filter(function (id) { return PLACES[id].dir === dir; }).forEach(function (id) {
    var p = PLACES[id];
    h += '<div class="sub">' + esc(p.label) + '</div>' +
      '<div class="field tight"><div class="name"><span class="m">🚶</span>Pieszo</div>' + stepper(id + '.walk', placeTime(id, 'walk')) + '</div>';
    h += p.bike == null ? '<div class="only">🚴 rower niedostępny — tylko pieszo</div>'
      : '<div class="field tight"><div class="name"><span class="m">🚴</span>Rowerem</div>' + stepper(id + '.bike', placeTime(id, 'bike')) + '</div>';
  });
  h += '</div><h2>Zapas, ' + DIRS[dir].toLowerCase() + '</h2><div class="card">' +
    '<div class="field"><div class="name"><span class="m">🚶</span>Pieszo<small>bufor doliczany do dojścia</small></div>' + stepper('buf.' + dir + '.walk', bufTime(dir, 'walk')) + '</div>' +
    '<div class="field"><div class="name"><span class="m">🚴</span>Rowerem<small>np. na zapięcie roweru</small></div>' + stepper('buf.' + dir + '.bike', bufTime(dir, 'bike')) + '</div></div>' +
    '<p class="note">Zmiany zapisują się od razu, tylko w tym telefonie.</p>' +
    '<a class="btn ghost" id="reset">Przywróć domyślne</a>';
  return h;
}

function viewCommon() {
  var h = '<header><h1>Wspólne</h1></header><div class="card">';
  ['wake', 'snooze'].forEach(function (k) {
    h += '<div class="field"><div class="name">' + COMMON[k].label + '<small>' + COMMON[k].hint + '</small></div>' + stepper('common.' + k, commonTime(k)) + '</div>';
  });
  return h + '</div><p class="note">Budzik = wyjście − ' + wakeMin() + ' min do windy − ' + snoozeMin() + ' min drzemki. Zmiany zapisują się od razu, tylko w tym telefonie i dotyczą wszystkich tras.</p>' +
    '<a class="btn ghost" id="resetc">Przywróć domyślne (wspólne)</a>';
}

var dataMsg = '';
function viewData() {
  var sch = getSchedule(), s = sch.s, m = s.meta || {}, today = todayStr();
  var expired = m.validTo && m.validTo < today;
  var h = '<header><h1>Rozkłady</h1></header><div class="hero" style="margin-top:0"><div class="label">Aktualne dane · ' + (sch.custom ? 'wczytane ręcznie' : 'wbudowane') + '</div>';
  Object.keys(s.places).forEach(function (id) {
    var p = s.places[id], src = p.deps || {};
    if (p.periods && p.periods.length) src = p.periods.reduce(function (b, q) { var n = ((q.deps || {}).weekday || []).length; return n > b.n ? { n: n, d: q.deps } : b; }, { n: -1, d: {} }).d;
    var n = Object.keys(src).map(function (d) { return (src[d] || []).length + ' (' + d + ')'; });
    var exp = p.validTo && p.validTo < today;
    h += '<div style="margin-top:12px;font-size:18px"><b>' + ICON[p.kind] + ' ' + esc(p.name) + '</b></div><div class="note">' +
      (n.length ? n.join(', ') + ' odjazdów' : '<span style="color:var(--warn)">brak danych</span>') +
      (p.validTo ? ' · do ' + p.validTo + (exp ? ' <span style="color:var(--warn)">(wygasł)</span>' : '') : '') + '</div>';
  });
  h += '<div class="note" style="margin-top:12px">Ważny: ' + (m.validFrom || '?') + ' → ' + (m.validTo || 'brak daty') + '</div>' +
    (m.note ? '<div class="note">' + esc(m.note) + '</div>' : '') + '</div>';
  Object.keys(s.places).forEach(function (id) { var en = expiryNote(s.places[id].name, s.places[id].validTo, today); if (en) h += '<div class="warn">' + esc(en) + '</div>'; });
  if (expired) h += '<div class="warn">Ten rozkład wygasł ' + esc(m.validTo) + '. Wczytaj nowy.</div>';
  if (dataMsg) h += '<div class="warn" style="color:var(--text)">' + esc(dataMsg) + '</div>';
  h += '<h2>Wczytaj zaktualizowany rozkład</h2>' +
    '<label class="btn" for="file">📂 Wybierz plik JSON</label><input type="file" id="file" accept=".json,.js,application/json">' +
    '<p class="note" style="text-align:center">albo wklej zawartość:</p>' +
    '<textarea id="paste" placeholder=\'{"meta":{"validTo":"2027-06-30"},"places":{"mpk-psie-pole":{"name":"MPK Psie Pole","kind":"bus","deps":{"weekday":[["08:01","111","Brucknera"]]}}}}\'></textarea>' +
    '<a class="btn" id="saveJson">Zweryfikuj i zapisz</a>' +
    (sch.custom ? '<a class="btn ghost" id="builtin">Wróć do wbudowanego rozkładu</a>' : '') +
    '<p class="note">Wbudowany rozkład aktualizuje się sam po wdrożeniu nowej wersji (gdy telefon ma internet). Wczytany ręcznie ma pierwszeństwo, dopóki go nie usuniesz.</p>';
  return h;
}

function validate(o) {
  if (!o || typeof o !== 'object' || !o.places || typeof o.places !== 'object') return 'Brak pola "places".';
  var ids = Object.keys(o.places), n = 0;
  if (!ids.length) return 'Pusta lista "places".';
  for (var i = 0; i < ids.length; i++) {
    var p = o.places[ids[i]];
    if (!p || !p.name || !p.kind) return 'Miejsce ' + ids[i] + ': brak "name" lub "kind".';
    var days = Object.keys(p.deps || {});
    for (var j = 0; j < days.length; j++) {
      var list = p.deps[days[j]];
      if (!Array.isArray(list)) return ids[i] + '.' + days[j] + ': to nie jest lista.';
      for (var k = 0; k < list.length; k++) {
        if (!Array.isArray(list[k]) || !/^\d{1,2}:\d{2}$/.test(list[k][0]) || typeof list[k][1] !== 'string') return ids[i] + '.' + days[j] + '[' + k + ']: oczekiwano ["HH:MM","linie","przez"].';
        n++;
      }
    }
  }
  return n ? null : 'Brak jakichkolwiek odjazdów.';
}

function saveSchedule(text) {
  var o;
  try { o = JSON.parse(text); } catch (e) { dataMsg = 'To nie jest poprawny JSON: ' + e.message; return render(); }
  var err = validate(o);
  if (err) { dataMsg = 'Nie zapisano. ' + err; return render(); }
  save('schedule', o); dataMsg = 'Zapisano. Rozkład wczytany.'; render();
}

// ---------- router ----------
var lastRoute = null;   // re-rendering the same route (probe, 15 s refresh) must keep the scroll position
function render() {
  var keepY = location.hash === lastRoute ? (window.scrollY || 0) : 0; lastRoute = location.hash;
  var app = document.getElementById('app'), r = (location.hash || '#/').slice(2).split('/'), tab = 'plan', h;
  if (r[0] === 'mode') h = viewMode(r[1] === 'home' ? 'home' : 'work');
  else if (r[0] === 'plan') { var d = r[1] === 'home' ? 'home' : 'work', m = MODES[r[2]] ? r[2] : 'bus'; h = viewPlan(d, m, r[3]); }
  else if (r[0] === 'settings') { tab = 'settings'; h = viewSettings(r[1] === 'home' ? 'home' : 'work'); }
  else if (r[0] === 'data') { tab = 'data'; h = viewData(); }
  else if (r[0] === 'status') { tab = 'status'; h = viewStatus(); }
  else if (r[0] === 'common') { tab = 'common'; h = viewCommon(); }
  else h = viewDir();
  app.innerHTML = h;
  document.querySelectorAll('nav.tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab); });
  window.scrollTo(0, keepY);
  var nl = document.getElementById('nowline');
  if (pendingScroll && nl && nl.getBoundingClientRect) { pendingScroll = false; window.scrollTo(0, Math.max(0, nl.getBoundingClientRect().top + (window.scrollY || 0) - 160)); }
  bind(r);
}

function bind(r) {
  var $ = function (id) { return document.getElementById(id); };
  document.querySelectorAll('[data-s]').forEach(function (b) {
    b.onclick = function () {
      var k = b.dataset.s, d = +b.dataset.d, y = window.scrollY;
      if (k.indexOf('ov.') === 0) {
        var key = k.slice(3), cur = ov[key], c = computeRows(r[1], r[2]).rows[0];
        if (cur == null) cur = key === 'buf' ? c.buf : c.acc;
        ov[key] = Math.max(0, cur + d);
      } else {
        var parts = k.split('.'), cur2;
        if (parts[0] === 'common') { cur2 = commonTime(parts[1]); settings[parts[1]] = Math.min(180, Math.max(0, cur2 + d)); }
        else {
          cur2 = parts[0] === 'buf' ? bufTime(parts[1], parts[2]) : placeTime(parts[0], parts[1]);
          settings[k] = Math.max(0, cur2 + d);
        }
        save('settings', settings);
      }
      render(); window.scrollTo(0, y);
    };
  });
  if ($('how')) $('how').querySelectorAll('a').forEach(function (a) { a.onclick = function () { how = a.dataset.h; save('how', how); ov = {}; render(); }; });
  document.querySelectorAll('.tap[data-k]').forEach(function (el) { el.onclick = function () { detailKey = el.dataset.k; render(); }; });
  if ($('dclose')) $('dclose').onclick = function () { detailKey = null; render(); };
  if ($('dsheet')) $('dsheet').onclick = function (e) { if (e.target === $('dsheet')) { detailKey = null; render(); } };
  document.querySelectorAll('[data-c]').forEach(function (el) {
    el.onclick = function () {
      var dir = r[1] === 'home' ? 'home' : 'work', st = checkState(), i = st[dir].indexOf(el.dataset.c);
      if (i >= 0) st[dir].splice(i, 1); else st[dir].push(el.dataset.c);
      save('check', st); render();
    };
  });
  if ($('checkreset')) $('checkreset').onclick = function () { var dir = r[1] === 'home' ? 'home' : 'work', st = checkState(); st[dir] = []; save('check', st); render(); };
  if ($('adj')) $('adj').onclick = function () { sheetOpen = true; render(); };
  if ($('done')) $('done').onclick = function () { sheetOpen = false; render(); };
  if ($('reset')) $('reset').onclick = function () { if (confirm('Przywrócić domyślne czasy?')) { settings = {}; drop('settings'); render(); } };
  if ($('resetc')) $('resetc').onclick = function () { if (confirm('Przywrócić domyślne wartości wspólne?')) { delete settings.wake; delete settings.snooze; save('settings', settings); render(); } };
  if ($('saveJson')) $('saveJson').onclick = function () { saveSchedule($('paste').value); };
  if ($('builtin')) $('builtin').onclick = function () { drop('schedule'); dataMsg = 'Przywrócono wbudowany rozkład.'; render(); };
  if ($('file')) $('file').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var rd = new FileReader(); rd.onload = function () { saveSchedule(String(rd.result).replace(/^\s*window\.SCHEDULE\s*=\s*/, '').replace(/;\s*$/, '')); }; rd.readAsText(f);
  };
}

window.addEventListener('hashchange', function () { sheetOpen = false; detailKey = null; pendingScroll = true; ov = {}; dataMsg = ''; render(); });
setInterval(function () { if ((location.hash || '').indexOf('#/plan/') === 0 && !sheetOpen) { var y = window.scrollY; render(); window.scrollTo(0, y); } }, 15000);
pendingScroll = true;
render();
probeBuild();
if (document.addEventListener) document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastProbe > 300000) probeBuild(); });

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
