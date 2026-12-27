// Datenpipeline Vektor: Natural Earth 5.1.2 (gemeinfrei) -> vereinfachtes TopoJSON in drei Detailstufen.
// Quelle: https://github.com/nvkelso/natural-earth-vector (Tag v5.1.2), Ordner geojson/
// Aufruf: node scripts/build-geo.mjs <ordner-mit-geojson>
import mapshaper from 'mapshaper';
import fs from 'node:fs';

const src = process.argv[2] ?? '../dl';
const out = 'src/data/geo';
fs.mkdirSync(out, { recursive: true });

// 0 = Weltansicht (~110m), 1 = Kontinent (~50m), 2 = Nahansicht (~10m reduziert)
const levels = [['0', '2%'], ['1', '8%'], ['2', '30%']];
for (const [lvl, keep] of levels) {
  await mapshaper.runCommands(
    `-i ${src}/ne_10m_admin_0_countries_deu.geojson -rename-layers countries ` +
    `-filter-fields ADM0_A3,MAPCOLOR7 -rename-fields id=ADM0_A3,c=MAPCOLOR7 ` +
    `-simplify ${keep} weighted keep-shapes -clean ` +
    `-o format=topojson quantization=100000 id-field=id ${out}/countries-${lvl}.json`);
}
await mapshaper.runCommands(
  `-i ${src}/ne_50m_lakes.geojson -rename-layers lakes -filter 'scalerank<=2' -filter-fields name ` +
  `-simplify 30% keep-shapes -o format=topojson quantization=100000 ${out}/lakes.json`);
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(`${out}/${f}`).size);
