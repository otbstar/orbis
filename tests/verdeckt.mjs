// Browser-Test: Übungen verraten die Lösung nicht über eingeschaltete Ebenen (Ländernamen, Hauptstädte).
// Aufruf: node tests/verdeckt.mjs   (braucht dist/index.html, also vorher npm run build)
// Version 1.0 – Änderungshistorie:
// 1.0 (2026-12-27) Erstfassung: „Stimmt das?“ (Hauptstadt-Behauptungen) und Schatzsuche (Anfangsbuchstabe Land/Hauptstadt)
import { chromium } from 'playwright';
import path from 'node:path';

const url = 'file://' + path.resolve('dist/index.html');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const fails = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails.push(what); };

const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForSelector('.panel .inp', { timeout: 20000 });
await page.fill('.panel .inp', 'Testkind');
await page.click('text=Los geht’s');
await page.waitForSelector('#journeyBtn');

// Spieler hat Ländernamen und Hauptstädte eingeschaltet
await page.evaluate(() => { const a = window.orbis; a.userLayers.labels = true; a.userLayers.capitals = true; a.applyLayers(); });
const layers = () => page.evaluate(() => ({ labels: window.orbis.globe.layers.labels, capitals: window.orbis.globe.layers.capitals }));
const smallTitles = () => page.evaluate(() => [...document.querySelectorAll('.small')].map(e => e.title).filter(Boolean));
const panel = () => page.textContent('#panel');

// ---------- Stimmt das? ----------
await page.evaluate(() => {
  const a = window.orbis;
  a.startCheck(a.pack.items.filter(i => i.status === 'un' && i.capitals.length).slice(0, 40).map(i => i.id));
  const c = a.play.claims;
  c[0] = { ...c[0], kind: 'hauptstadt' };
  c[1] = { ...c[1], kind: 'nachbarn' };
});
for (const [i, kind, want] of [[0, 'hauptstadt', { labels: true, capitals: false }], [1, 'nachbarn', { labels: true, capitals: true }]]) {
  await page.evaluate(n => { const p = window.orbis.play; p.n = n; p.phase = 'frage'; p.ask(); }, i);
  await page.waitForTimeout(150);
  const l = await layers();
  check(l.labels === want.labels && l.capitals === want.capitals, `Stimmt das? (${kind}): Namen ${l.labels ? 'an' : 'aus'}, Hauptstädte ${l.capitals ? 'an' : 'aus'}`);
  const t = await panel();
  check(kind === 'hauptstadt' ? t.includes('Hauptstädte sind bei dieser Frage ausgeblendet') : !t.includes('ausgeblendet'), `Stimmt das? (${kind}): Hinweis ${kind === 'hauptstadt' ? 'sichtbar' : 'nicht nötig'}`);
}
await page.evaluate(() => window.orbis.endActivity());
let l = await layers();
check(l.labels && l.capitals, 'Nach „Stimmt das?“: eigene Ebenen wieder an');

// ---------- Schatzsuche ----------
await page.evaluate(() => {
  const a = window.orbis;
  a.startHunt();
  const q = a.play.qs;
  a.play.qs = [{ ...q[0], id: 'name' }, { ...q[0], id: 'hauptstadt' }, { ...q[0], id: 'binnen' }];
});
for (const [i, id, want] of [[0, 'name', { labels: false, capitals: false }], [1, 'hauptstadt', { labels: true, capitals: false }], [2, 'binnen', { labels: true, capitals: true }]]) {
  await page.evaluate(n => { const p = window.orbis.play; p.n = n; p.ask(); }, i);
  await page.waitForTimeout(150);
  const l2 = await layers();
  check(l2.labels === want.labels && l2.capitals === want.capitals, `Schatzsuche (${id}): Namen ${l2.labels ? 'an' : 'aus'}, Hauptstädte ${l2.capitals ? 'an' : 'aus'}`);
  const titles = await smallTitles();
  if (id === 'name') check(titles.length > 0 && titles.every(t => t === 'Kleiner Staat'), 'Schatzsuche (name): Kleinstaaten verraten ihren Namen nicht');
  const t = await panel();
  check(id === 'binnen' ? !t.includes('ausgeblendet') : t.includes('bei dieser Aufgabe ausgeblendet'), `Schatzsuche (${id}): Hinweis ${id === 'binnen' ? 'nicht nötig' : 'sichtbar'}`);
}
await page.evaluate(() => window.orbis.endActivity());
l = await layers();
check(l.labels && l.capitals, 'Nach der Schatzsuche: eigene Ebenen wieder an');
check(await page.evaluate(() => window.orbis.userLayers.labels && window.orbis.userLayers.capitals), 'Eigene Einstellungen unverändert');

// Ohne eingeschaltete Hauptstädte kein Hinweis (es ist nichts ausgeblendet worden)
await page.evaluate(() => { const a = window.orbis; a.userLayers.capitals = false; a.applyLayers(); a.startHunt(); const q = a.play.qs; a.play.qs = [{ ...q[0], id: 'hauptstadt' }]; a.play.n = 0; a.play.ask(); });
await page.waitForTimeout(150);
check(!(await panel()).includes('ausgeblendet'), 'Kein Hinweis, wenn die Ebene ohnehin aus ist');
await page.evaluate(() => window.orbis.endActivity());

await browser.close();
for (const e of errors) console.log('Seitenfehler: ' + e);
if (fails.length || errors.length) { console.log(`\n${fails.length} Prüfung(en) fehlgeschlagen, ${errors.length} Seitenfehler`); process.exit(1); }
console.log('\nverdeckt: alles ok');
