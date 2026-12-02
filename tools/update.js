// Pobiera aktualne rozkłady (MPK Wrocław + pociągi) i przepisuje app/data/schedule.js.
// Użycie: node tools/update.js   (Node 18+, wymaga polecenia `unzip` lub PowerShell na Windows)
// Źródła:
//  - MPK: lista plików API Otwartego Wrocławia -> dwa najnowsze obowiązujące pliki GTFS ("..._GTFS_DDMMRRRR")
//  - pociągi: https://mkuran.pl/gtfs/polish_trains.zip
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');

const LIST = 'https://api.open-data.cui.wroclaw.pl/od2-files/';
const TRAINS = 'https://mkuran.pl/gtfs/polish_trains.zip';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-update-'));

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}
function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32' && !process.env.MSYSTEM) {
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force '${zip}' '${dir}'`]);
  } else execFileSync('unzip', ['-o', '-q', zip, '-d', dir]);
}

(async () => {
  const files = await (await fetch(LIST)).json();
  const gtfs = files
    .map(f => { const m = /^OtwartyWroclaw_rozklad_jazdy_GTFS_(\d\d)(\d\d)(\d{4})$/.exec(f.nazwa_pliku_bez_rozszerzenia); return m && f.typ_pliku === 'zip' ? { url: f.download_url, from: `${m[3]}-${m[2]}-${m[1]}` } : null; })
    .filter(Boolean).sort((a, b) => a.from.localeCompare(b.from));
  if (!gtfs.length) throw new Error('Brak plików GTFS MPK na liście');
  const today = new Date().toISOString().slice(0, 10);
  const current = gtfs.filter(f => f.from <= today).pop();
  const use = gtfs.filter(f => !current || f.from >= current.from);
  console.log('MPK GTFS:', use.map(f => f.from).join(', '));

  const mpkDirs = [];
  for (const f of use) {
    const zip = path.join(work, `mpk-${f.from}.zip`), dir = path.join(work, `mpk-${f.from}`);
    await download(f.url, zip); unzip(zip, dir); mpkDirs.push(dir);
  }
  const tz = path.join(work, 'trains.zip'), td = path.join(work, 'trains');
  await download(TRAINS, tz); unzip(tz, td);

  const run = (script, ...args) => execFileSync(process.execPath, [path.join(__dirname, script), ...args], { stdio: 'inherit' });
  run('gen-trains.js', td);
  run('gen-mpk.js', ...mpkDirs);
  fs.rmSync(work, { recursive: true, force: true });
})().catch(e => { console.error(e.message); process.exit(1); });
