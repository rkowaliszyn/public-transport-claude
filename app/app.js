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
// Odjazdy miejsca na dany dzień: najpierw okresy (periods: from/to/skip/deps), potem zwykłe deps.
function depsFor(pl, day, date) {
  var ps = pl.periods || [];
  for (var i = 0; i < ps.length; i++) {
    var p = ps[i];
    if (p.from <= date && date <= p.to && !(p.skip && p.skip.indexOf(date) >= 0)) return p.deps && p.deps[day];
  }
  return pl.periods ? null : pl.deps && pl.deps[day];
}
// Ile dni zostało do końca ważności (0 = ostatni dzień); null gdy brak daty.
function daysLeft(validTo, date) {
  if (!validTo) return null;
  var a = validTo.split('-'), b = date.split('-');
  return Math.round((Date.UTC(+a[0], a[1] - 1, +a[2]) - Date.UTC(+b[0], b[1] - 1, +b[2])) / 86400000);
}
var WARN_DAYS = 3;
function expiryNote(name, validTo, date) {
  var n = daysLeft(validTo, date);
  if (n == null || n < 0 || n > WARN_DAYS) return null;
  return '⚠️ ' + name + ': rozkład kończy się ' + validTo + (n === 0 ? ' (dziś ostatni dzień)' : n === 1 ? ' (jutro)' : ' (za ' + n + ' dni)') + '. Nowy wczyta się sam, gdy telefon ma internet.';
}
var DAYPL ={ weekday: 'dni robocze', saturday: 'sobotę', sunday: 'niedzielę' };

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

// ---------- widoki ----------
function viewDir() {
  var last = load('last', null);
  return '<header><div class="step">Krok 1 z 2</div><h1>Dokąd jedziesz?</h1></header>' +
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
function computeRows(dir, mode) {
  var sch = getSchedule().s, day = dayType(), now = nowMin(), rows = [], notes = [];
  Object.keys(PLACES).forEach(function (id) {
    var p = PLACES[id];
    if (p.dir !== dir || (mode !== 'both' && p.kind !== mode)) return;
    var acc = ov['acc.' + id] != null ? ov['acc.' + id] : placeTime(id, how);
    if (acc == null) { notes.push(ICON.bike + ' ' + (sch.places[id] ? sch.places[id].name : id) + ': rower niedostępny, tylko pieszo.'); return; }
    var buf = ov.buf != null ? ov.buf : bufTime(dir, how);
    var pl = sch.places && sch.places[id], date = todayStr(), deps = pl && depsFor(pl, day, date);
    if (pl && pl.validTo && date > pl.validTo) { notes.push(pl.name + ': rozkład wygasł ' + pl.validTo + '. Wczytaj nowy.'); return; }
    var en = pl && expiryNote(pl.name, pl.validTo, date); if (en) notes.push(en);
    if (!deps || !deps.length) { notes.push((pl ? pl.name : id) + ': brak rozkładu na ' + (DAYPL[day] || day) + '.'); return; }
    deps.forEach(function (d) {
      var go = toMin(d[0]) - acc - buf;
      if (go >= now) rows.push({ id: id, kind: p.kind, name: pl.name, t: d[0], lines: String(d[1]).split(','), favs: pl.favorites || [], via: d[2] || pl.name, acc: acc, buf: buf, go: go, left: go - now });
    });
  });
  rows.sort(function (a, b) { return a.go - b.go; });
  return { rows: rows, notes: notes };
}

function viewPlan(dir, mode) {
  save('last', { dir: dir, mode: mode });
  var c = computeRows(dir, mode), rows = c.rows, r = rows[0];
  var accLabel = how === 'bike' ? 'Dojazd' : 'Dojście';
  var h = crumbs([{ t: 'Plan', href: '#/' }, { t: DIRS[dir], href: '#/mode/' + dir }, { t: MODES[mode] }]) +
    seg([{ k: 'train', t: '🚆 Pociąg', href: '#/plan/' + dir + '/train' }, { k: 'bus', t: '🚌 MPK', href: '#/plan/' + dir + '/bus' }, { k: 'both', t: '🔀 Oba', href: '#/plan/' + dir + '/both' }], mode) +
    '<div class="seg" id="how"><a data-h="walk" class="' + (how === 'walk' ? 'on' : '') + '">🚶 Pieszo</a><a data-h="bike" class="' + (how === 'bike' ? 'on' : '') + '">🚴 Rowerem</a></div>';
  var nm = nowMin();
  h += '<p class="note" style="margin-top:10px">' + DIRS[dir] + ' · teraz ' + hm(nm) + '</p>';
  c.notes.forEach(function (n) { h += '<div class="warn">' + esc(n) + '</div>'; });
  if (!r) {
    return h + '<div class="empty">Brak kolejnych odjazdów w rozkładzie.<br><small>Wczytaj aktualny rozkład w zakładce Rozkłady.</small></div>';
  }
  h += '<div class="hero' + (r.left <= 3 ? ' urgent' : '') + '"><div class="label">Wyjdź za</div>' +
    (r.left === 0 ? '<div class="count" style="font-size:56px">teraz!</div>' : '<div class="count">' + r.left + '<span>min</span></div>') +
    '<div class="at">o <b>' + hm(r.go) + '</b></div>' +
    '<div class="route"><div class="step-pill">' + ICON[how] + ' ' + accLabel + '<b>' + r.acc + ' min</b></div><span class="arrow">→</span>' +
    '<div class="step-pill">' + ICON[r.kind] + ' ' + esc(r.via) + '<b>' + chips(r.lines, r.kind, r.favs) + ' ' + r.t + '</b></div></div>' +
    '<div class="note">Na miejscu o ' + hm(r.go + r.acc) + ' · zapas ' + r.buf + ' min · odjazd ' + r.t + '</div></div>' +
    '<a class="adjust" id="adj"><span>' + ICON[how] + ' ' + accLabel + ' <b>' + r.acc + ' min</b> · zapas <b>+' + r.buf + ' min</b></span><span style="color:var(--accent)">Zmień dla tego razu</span></a>';
  if (rows.length > 1) {
    h += '<h2>Kolejne odjazdy</h2><div class="list-head"><span>Wyjdź za</span><span>Linia · skąd</span><span>Odjazd</span></div>' +
      rows.slice(1, 25).map(function (x) {
        return '<div class="row-item"><div class="in">' + x.left + '<small>min</small></div><div class="meta"><b>' + chips(x.lines, x.kind, x.favs) + '</b> ' + esc(x.via) +
          '<br>' + ICON[how] + ' wyjście ' + hm(x.go) + '</div><div class="t"><b>' + x.t + '</b>odjazd</div></div>';
      }).join('');
  }
  var sch = getSchedule();
  h += '<p class="note">' + (sch.custom ? 'Rozkład wczytany ręcznie.' : 'Rozkład wbudowany.') + ' Działa offline.</p>';
  h += '<div class="sheet-bg' + (sheetOpen ? ' open' : '') + '" id="sheet"><div class="sheet"><h3>Dla tego wyjścia</h3><p class="note" style="margin:0 0 8px">Nie zmienia ustawień domyślnych.</p>' +
    '<div class="field"><div class="name">' + ICON[how] + ' ' + accLabel + '<small>' + esc(r.name) + '</small></div>' + stepper('ov.acc.' + r.id, r.acc) + '</div>' +
    '<div class="field"><div class="name">Zapas<small>domyślnie ' + bufTime(dir, how) + ' min</small></div>' + stepper('ov.buf', r.buf) + '</div>' +
    '<a class="btn" id="done">Gotowe</a></div></div>';
  return h;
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
function render() {
  var app = document.getElementById('app'), r = (location.hash || '#/').slice(2).split('/'), tab = 'plan', h;
  if (r[0] === 'mode') h = viewMode(r[1] === 'home' ? 'home' : 'work');
  else if (r[0] === 'plan') { var d = r[1] === 'home' ? 'home' : 'work', m = MODES[r[2]] ? r[2] : 'bus'; h = viewPlan(d, m); }
  else if (r[0] === 'settings') { tab = 'settings'; h = viewSettings(r[1] === 'home' ? 'home' : 'work'); }
  else if (r[0] === 'data') { tab = 'data'; h = viewData(); }
  else h = viewDir();
  app.innerHTML = h;
  document.querySelectorAll('nav.tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab); });
  window.scrollTo(0, 0 && 0);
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
        cur2 = parts[0] === 'buf' ? bufTime(parts[1], parts[2]) : placeTime(parts[0], parts[1]);
        settings[k] = Math.max(0, cur2 + d); save('settings', settings);
      }
      render(); window.scrollTo(0, y);
    };
  });
  if ($('how')) $('how').querySelectorAll('a').forEach(function (a) { a.onclick = function () { how = a.dataset.h; save('how', how); ov = {}; render(); }; });
  if ($('adj')) $('adj').onclick = function () { sheetOpen = true; render(); };
  if ($('done')) $('done').onclick = function () { sheetOpen = false; render(); };
  if ($('reset')) $('reset').onclick = function () { if (confirm('Przywrócić domyślne czasy?')) { settings = {}; drop('settings'); render(); } };
  if ($('saveJson')) $('saveJson').onclick = function () { saveSchedule($('paste').value); };
  if ($('builtin')) $('builtin').onclick = function () { drop('schedule'); dataMsg = 'Przywrócono wbudowany rozkład.'; render(); };
  if ($('file')) $('file').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var rd = new FileReader(); rd.onload = function () { saveSchedule(String(rd.result).replace(/^\s*window\.SCHEDULE\s*=\s*/, '').replace(/;\s*$/, '')); }; rd.readAsText(f);
  };
}

window.addEventListener('hashchange', function () { sheetOpen = false; ov = {}; dataMsg = ''; render(); });
setInterval(function () { if ((location.hash || '').indexOf('#/plan/') === 0 && !sheetOpen) { var y = window.scrollY; render(); window.scrollTo(0, y); } }, 15000);
render();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
