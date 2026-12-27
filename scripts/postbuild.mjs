// Nach dem Build: <style> vor das große <script> in den <head> ziehen (schnellere erste Anzeige).
import fs from 'node:fs';
const f = 'dist/index.html';
let s = fs.readFileSync(f, 'utf8');
const m = s.match(/<style[^>]*>[\s\S]*?<\/style>/);
if (m) {
  s = s.replace(m[0], '');
  s = s.replace(/<script type="module"/, m[0] + '\n  <script type="module"');
}
fs.writeFileSync(f, s);
fs.copyFileSync(f, 'ORBIS.html'); // spielbare Kopie im Hauptordner
console.log('postbuild ok', s.indexOf('<style') < s.indexOf('<script'));
