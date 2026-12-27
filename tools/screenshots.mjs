// ORBIS – Screenshots für die README: wählt aus den Bildern der Browser-Tests aus, verkleinert sie und speichert JPEG.
// Aufruf: node tools/screenshots.mjs <ordner mit Test-Screenshots> <zielordner, z. B. docs/img>
//   Die Test-Screenshots entstehen mit: node tests/smoke.mjs <ordner>; node tests/features.mjs <ordner>; node tests/mitmach.mjs <ordner>
// Version 1.0 – Änderungshistorie:
// 1.0 (2026-12-27) Erstfassung (für .github/workflows/screenshots.yml, läuft auch lokal)
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const [src = 'shots', dst = 'docs/img'] = process.argv.slice(2);
fs.mkdirSync(dst, { recursive: true });

/** Zielname → Testbild (in dieser Reihenfolge auch in der README) */
export const PICKS = [
  ['01-home.jpg', 'desktop-1-start.png'],
  ['02-puzzle.jpg', 'm-03-puzzle-halb.png'],
  ['03-quiz-feedback.jpg', 'desktop-6-feedback.png'],
  ['04-flight.jpg', 'f-06-flug.png'],
  ['05-true-size.jpg', 'f-12-wahre-groesse.png'],
  ['06-country-scales.jpg', 'm-10-waage.png'],
  ['07-treasure-hunt.jpg', 'm-08-schatz.png'],
  ['08-night-lights.jpg', 'f-14-wahrzeichen.png'],
  ['09-passport.jpg', 'm-13-pass.png'],
];
const MOBILE = ['mobil-1-start.png', 'm-16-handy-puzzle.png'];

const missing = [...PICKS.map(p => p[1]), ...MOBILE].filter(f => !fs.existsSync(path.join(src, f)));
if (missing.length) { console.log(`::error::Screenshots fehlen: ${missing.join(', ')}`); process.exit(1); }

for (const [out, file] of PICKS) {
  await sharp(path.join(src, file)).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(dst, out));
}

// Handy: zwei Ansichten nebeneinander auf hellem Grund
const h = 760, gap = 40, pad = 30;
const phones = await Promise.all(MOBILE.map(f => sharp(path.join(src, f)).resize({ height: h }).png().toBuffer({ resolveWithObject: true })));
const width = phones.reduce((w, p) => w + p.info.width, 0) + gap * (phones.length - 1) + pad * 2;
let x = pad;
const layers = phones.map(p => { const l = { input: p.data, left: x, top: pad }; x += p.info.width + gap; return l; });
await sharp({ create: { width, height: h + pad * 2, channels: 3, background: '#eef3f1' } }).composite(layers).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(dst, '10-mobile.jpg'));

let total = 0;
for (const f of fs.readdirSync(dst).filter(f => f.endsWith('.jpg')).sort()) { const s = fs.statSync(path.join(dst, f)).size; total += s; console.log(`${f}  ${(s / 1024).toFixed(0)} KB`); }
console.log(`zusammen ${(total / 1024).toFixed(0)} KB`);
