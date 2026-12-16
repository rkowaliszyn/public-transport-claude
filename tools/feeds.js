// Shared helper: parse the Open Wroclaw file list into MPK GTFS feeds, sorted by start date.
// File names look like "OtwartyWroclaw_rozklad_jazdy_GTFS_DDMMYYYY"; the date is the first valid day.
const LIST = 'https://api.open-data.cui.wroclaw.pl/od2-files/';
const RE = /^OtwartyWroclaw_rozklad_jazdy_GTFS_(\d\d)(\d\d)(\d{4})$/;

function mpkFeeds(files) {
  return files
    .map(f => { const m = RE.exec(f.nazwa_pliku_bez_rozszerzenia); return m && f.typ_pliku === 'zip' ? { url: f.download_url, from: `${m[3]}-${m[2]}-${m[1]}` } : null; })
    .filter(Boolean).sort((a, b) => a.from.localeCompare(b.from));
}
module.exports = { LIST, mpkFeeds };
