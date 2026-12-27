// Flaggen aus flag-icons (MIT, https://github.com/lipis/flag-icons) für alle Länder des Pakets,
// mit SVGO verkleinert, als JSON { ISO2: svg } gebündelt.
import fs from 'node:fs';
import { optimize } from 'svgo';
const pack = JSON.parse(fs.readFileSync('data/packs/laender-hauptstaedte.json', 'utf8'));
const out = {};
let raw = 0, min = 0;
for (const it of pack.items) {
  const f = `node_modules/flag-icons/flags/4x3/${it.iso2.toLowerCase()}.svg`;
  const svg = fs.readFileSync(f, 'utf8');
  raw += svg.length;
  const o = optimize(svg, { multipass: true, floatPrecision: 1, plugins: ['preset-default', 'removeDimensions'] }).data;
  min += o.length;
  out[it.iso2] = o;
}
fs.writeFileSync('src/data/flags.json', JSON.stringify(out));
console.log('Flaggen', Object.keys(out).length, 'roh', raw, 'klein', min);
