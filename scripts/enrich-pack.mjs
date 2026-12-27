// Einmalig: ergänzt das Länderpaket um ISO-2-Codes (für Flaggen) und „Wusstest du?“-Fakten.
// Aufruf: node scripts/enrich-pack.mjs <ne-geojson-ordner> <facts.json>
import fs from 'node:fs';
const [dir = '../dl', factsFile] = process.argv.slice(2);
const packFile = 'data/packs/laender-hauptstaedte.json';
const pack = JSON.parse(fs.readFileSync(packFile, 'utf8'));
const ne = JSON.parse(fs.readFileSync(`${dir}/ne_10m_admin_0_countries_deu.geojson`, 'utf8')).features.map(f => f.properties);
const by = new Map(ne.map(x => [x.ADM0_A3, x]));
const FIX = { KOS: 'XK', PSE: 'PS', ESH: 'EH', NRU: 'NR', FRA: 'FR', NOR: 'NO', TWN: 'TW' };
const facts = factsFile ? JSON.parse(fs.readFileSync(factsFile, 'utf8')) : {};
for (const it of pack.items) {
  const n = by.get(it.geoId);
  let a2 = n.ISO_A2_EH && n.ISO_A2_EH !== '-99' ? n.ISO_A2_EH : n.ISO_A2;
  if (FIX[it.id]) a2 = FIX[it.id];
  it.iso2 = String(a2).toUpperCase();
  if (facts[it.id]) it.trivia = facts[it.id];
}
pack.version = '2026.10.30';
fs.writeFileSync(packFile, JSON.stringify(pack, null, 1));
console.log('ok', pack.items.length, pack.items.filter(i => i.trivia).length);
