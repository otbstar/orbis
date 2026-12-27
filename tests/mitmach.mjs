// Browser-Test der Mitmach-Spiele (0.3): echte Maus-/Finger-Bedienung, ganze Etappe, Weltlabor, Umstieg alter Profile.
// Aufruf: node tests/mitmach.mjs [ausgabeordner]
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
const out = process.argv[2] ?? 'shots';
fs.mkdirSync(out, { recursive: true });
const errors = [];
const url = 'file://' + path.resolve('dist/index.html');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mk = async (o) => { const c = await browser.newContext({ reducedMotion: 'reduce', ...o }); const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); }); return p; };
let page = await mk({ viewport: { width: 1366, height: 820 } });
const wait = ms => page.waitForTimeout(ms);
const shot = n => page.screenshot({ path: `${out}/m-${n}.png` });
const assert = (c, t) => { if (!c) throw new Error(t); };
const step = async (name, fn) => { const t = Date.now(); try { await fn(); console.log('ok  ', name, ((Date.now() - t) / 1000).toFixed(1) + 's'); } catch (e) { errors.push(name + ': ' + e.message.split('\n')[0]); console.log('FAIL', name, e.message.split('\n')[0]); await shot('fehler-' + name.replace(/\W+/g, '_')); } };
/** Bildschirmposition eines Lands (Hauptteil) */
const at = (geo) => page.evaluate(g => { const a = window.orbis, c = a.test.centroid(g), p = a.globe.project(c[0], c[1]), r = a.globe.el.getBoundingClientRect(); return p && [p[0] + r.left, p[1] + r.top]; }, geo);
const enter = async (name) => { await page.goto(url); await page.waitForSelector('.panel .inp'); await page.fill('.panel .inp', name); await page.click('button:text-is("Los geht’s")'); await page.waitForSelector('#journeyBtn'); await wait(500); };

await step('Start', () => enter('Mia'));

await step('Umschauen: Land auf dem Globus antippen', async () => {
  await page.click('#journeyBtn');
  await page.waitForSelector('.look .piece');
  await wait(700);
  for (const g of ['DEU', 'FRA', 'POL', 'AUT', 'CHE', 'NLD']) { const p = await at(g); assert(p, 'nicht sichtbar ' + g); await page.mouse.click(p[0], p[1]); await wait(150); }
  assert(await page.locator('.look .piece.done').count() === 6, 'nicht alle gefunden');
  await page.click('#exDone');
  await page.waitForSelector('#nextStation');
  assert(await page.locator('.newstamps .stampi').count() === 6, 'Stempel fehlen');
  await shot('01-stempel');
});

await step('Puzzle: ziehen, daneben legen, Hilfe, anklicken und ablegen', async () => {
  await page.click('#nextStation');
  await page.waitForSelector('.pieces .piece');
  await wait(800);
  const drag = async (sel, x, y) => { const b = await page.locator(sel).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(700, 500, { steps: 4 }); await page.mouse.move(x, y, { steps: 6 }); };
  const fr = await at('FRA');
  await drag('.piece[data-id=POL]', fr[0], fr[1]);
  await wait(200); await shot('02-puzzle-ziehen');
  await page.mouse.up(); await wait(150);
  assert(await page.locator('.piece[data-id=POL]').count() === 1, 'Polen darf in Frankreich nicht einrasten');
  assert(/osten/i.test(await page.locator('.bubble').innerText()), 'Richtung fehlt: ' + await page.locator('.bubble').innerText());
  for (const g of ['FRA', 'POL', 'DEU', 'AUT']) { const p = await at(g); await drag(`.piece[data-id=${g}]`, p[0] + 6, p[1] - 5); await page.mouse.up(); await wait(200); assert(await page.locator(`.piece[data-id=${g}]`).count() === 0, g + ' rastet nicht ein'); }
  await shot('03-puzzle-halb');
  const nl = await at('NLD'); await page.click('.piece[data-id=NLD]'); await page.mouse.click(nl[0], nl[1]); await wait(200);
  assert(await page.locator('.piece[data-id=NLD]').count() === 0, 'Anklicken und Ablegen geht nicht');
  // Hell/Dunkel mitten im Spiel, danach zurück
  await page.click('#themeBtn'); await wait(300); await shot('03b-puzzle-dunkel'); await page.click('#themeBtn'); await wait(300);
  // Tastatur
  await page.locator('.piece[data-id=CHE]').focus(); await page.keyboard.press('Enter');
  await page.evaluate(() => { const c = window.orbis.test.centroid('CHE'); window.orbis.globe.flyTo(c[0], c[1], 5, 1); }); await wait(500);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#nextStation', { timeout: 8000 });
  await shot('04-puzzle-fertig');
});

await step('Länderreise über den Globus', async () => {
  await page.click('#nextStation');
  await page.waitForSelector('.route');
  await wait(700);
  const best = await page.evaluate(() => window.orbis.play.t.best);
  const sea = await page.evaluate(() => { const a = window.orbis; a.play.onGlobeClick(null, 0, 0); return document.querySelector('.bubble').innerText; });
  assert(/Wasser/.test(sea), 'Meer-Antwort fehlt');
  await shot('05-reise');
  for (const g of best.slice(1)) { const p = await at(g); if (p && p[0] < 880) await page.mouse.click(p[0], p[1]); else await page.evaluate(x => window.orbis.play.onGlobeClick(x), g); await wait(200); }
  await page.waitForSelector('#nextStation', { timeout: 8000 });
  await shot('06-reise-ziel');
});

await step('Finale und Etappe geschafft', async () => {
  await page.click('#nextStation');
  for (let i = 0; i < 60; i++) {
    if (await page.locator('.result').count()) break;
    if (await page.locator('#nextBtn').count()) { await page.click('#nextBtn'); await wait(120); continue; }
    const right = await page.evaluate(() => { const p = window.orbis.play; const c = p.s.current; if (c.dir === 'loc') { p.onGlobeClick(c.item.geoId, c.item.label[0], c.item.label[1]); return -1; } return p.options.findIndex(o => o.item.id === c.item.id); });
    if (right >= 0) await page.locator('.opt').nth(right).click();
    await wait(150);
  }
  await page.waitForSelector('text=Etappe geschafft');
  await shot('07-etappe');
  await page.click('text=Zur Reisekarte');
  await page.waitForSelector('.trail li.done');
  await page.click('[aria-label="Zurück"]');
  assert(/Hoher Norden/.test(await page.locator('#journeyBtn').innerText()), 'nächste Etappe fehlt');
  assert(await page.locator('.wk i.on').count() === 1, 'Reisetag fehlt');
});

await step('Stimmt das?', async () => {
  await page.click('.t-check'); await page.click('#anyBtn');
  for (let i = 0; i < 40; i++) {
    if (await page.locator('.done h2').count()) break;
    if (await page.locator('#nextBtn').count()) { await page.click('#nextBtn'); continue; }
    if (await page.locator('.opt').count()) { const r = await page.evaluate(() => window.orbis.play.c.fix.right); await page.locator('.opt', { hasText: r }).first().click(); await wait(100); continue; }
    await page.click(await page.evaluate(() => window.orbis.play.c.truth) ? '#ja' : '#nein'); await wait(100);
  }
  assert(/8 von 8/.test(await page.locator('.done').innerText()), 'Zählung falsch: ' + await page.locator('.done').innerText());
  await page.click('text=Übersicht');
});

await step('Schatzsuche', async () => {
  await page.click('.t-hunt');
  for (let i = 0; i < 6; i++) {
    const r = await page.evaluate(() => { const a = window.orbis, q = a.play.qs[a.play.n]; const no = a.pack.items.find(x => x.status === 'un' && !q.ok(x)); a.play.onGlobeClick(no.geoId, 0, 0); const log = document.querySelector('.log li')?.innerText; const yes = a.pack.items.find(x => x.status === 'un' && q.ok(x)); a.play.onGlobeClick(yes.geoId, 0, 0); return log; });
    assert(r, 'Erklärung fehlt');
    if (i === 0) { await wait(500); await shot('08-schatz'); }
    await page.click('#nextBtn');
  }
  await page.waitForSelector('text=Schatztruhe voll'); await page.click('text=Übersicht');
});

const lab = async id => { await page.click('.t-lab'); await page.click(`[data-lab=${id}]`); await wait(500); };
await step('Labor: Sonne', async () => {
  await lab('sonne');
  for (let i = 0; i < 4; i++) {
    const s = await page.evaluate(() => { const p = window.orbis.play; const g = p.goals[p.n]; for (let d = 0; d < 365; d += 3) for (let h = 0; h < 24; h += 0.5) { p.day = d; p.hour = h; if (g.ok(window.orbis.test.sun(p.date()))) return [d, h]; } });
    assert(s, 'unlösbar');
    await page.locator('.dial input').nth(1).fill(String(s[0])); await page.locator('.dial input').nth(0).fill(String(s[1]));
    await page.waitForSelector('#nextBtn'); if (i === 0) await shot('09-sonne');
    await page.click('#nextBtn');
  }
  await page.waitForSelector('text=Sonnenprofi'); await page.click('text=Übersicht');
  assert(await page.evaluate(() => !window.orbis.globe.dayNight.on), 'Nacht bleibt an');
});
await step('Labor: Waage', async () => {
  await lab('waage');
  for (let i = 0; i < 3; i++) {
    const n = await page.evaluate(() => window.orbis.play.s.solution.map(x => window.orbis.play.s.choices.indexOf(x)));
    for (const k of n) { if (await page.locator('#nextBtn').count()) break; await page.locator('#sctray .piece').nth(k).click(); await wait(60); }
    await page.waitForSelector('#nextBtn'); if (i === 0) { await wait(700); await shot('10-waage'); }
    await page.click('#nextBtn');
  }
  await page.waitForSelector('text=Ausgewogen'); await page.click('text=Übersicht');
});
await step('Labor: Tunnel und Flug', async () => {
  await lab('tunnel');
  for (let i = 0; i < 3; i++) { await page.click('#daheim'); await wait(100); await page.mouse.click(440, 450); await page.waitForSelector('#nextBtn'); if (i === 0) await shot('11-tunnel'); await page.click('#nextBtn'); await wait(100); }
  await page.waitForSelector('text=Durchgegraben'); await page.click('text=Übersicht');
  // Tastatur: Globus ansteuern, Enter wählt die Mitte
  await lab('tunnel'); await page.keyboard.press('Tab'); await page.locator('.globe-canvas').focus(); await page.keyboard.press('ArrowLeft');
  assert(await page.locator('.crosshair').isVisible(), 'Fadenkreuz fehlt'); await page.keyboard.press('Enter'); await wait(150);
  assert(/Vermutung/.test(await page.locator('.bubble').innerText()), 'Tastatur wählt nicht'); await page.keyboard.press('Escape');
  await lab('flug');
  for (let i = 0; i < 3; i++) { await page.mouse.click(440, 400); await page.waitForSelector('#flachBtn'); if (i === 0) { await page.click('#flachBtn'); await wait(900); await shot('12-flug-flach'); } await page.click('#nextBtn'); await wait(300); }
  await page.waitForSelector('text=Gut geflogen'); await page.click('text=Übersicht');
  assert(await page.evaluate(() => !window.orbis.globe.isFlat), 'Karte bleibt flach');
  assert(await page.evaluate(() => window.orbis.profile.stats.labs.length) === 4, 'Labor-Zähler');
});

await step('Pass, Begleiter, Kleidung, Wochenziel, neu laden', async () => {
  await page.click('#passBtn'); assert(await page.locator('.stampi:not(.off)').count() >= 6, 'Pass leer'); await shot('13-pass'); await page.click('[aria-label="Zurück"]');
  await page.click('#buddyBtn'); await page.click('.buddybtn >> text=Nuri'); await page.click('text=Reiseschal'); await page.click('.goal >> text=5'); await wait(200); await shot('14-begleiter');
  await page.reload(); await page.waitForSelector('#journeyBtn');
  const p = await page.evaluate(() => { const x = window.orbis.profile; return [x.companion, x.outfit, x.weekGoal, x.days.length]; });
  assert(JSON.stringify(p) === '["nuri","schal",5,1]', 'nicht gespeichert: ' + JSON.stringify(p));
});

await step('Altes Profil (0.2.0) übernehmen', async () => {
  const r = await page.evaluate(async () => {
    const a = window.orbis, day = 86400000, now = Date.now();
    const old = { id: 'alt', name: 'Papa', color: '#ef4444', stufe: 'profi', created: now - 40 * day, xp: 900, streak: { count: 0, lastDay: '2026-01-01', freezes: 0, best: 4 }, settings: { palette: 'standard', sound: true, effects: true, theme: 'auto', includeSpecial: false, timer: true, speak: false, daynight: false },
      progress: { 'laender-hauptstaedte:FRA:c2k': { box: 3, due: 0, seen: 4, right: 3, wrong: 1, last: now - day, log: [] } }, history: [{ t: now - 3 * day, mode: 'auswahl', total: 10, right: 8 }, { t: now - 9 * day, mode: 'auswahl', total: 10, right: 7 }], badges: {}, stats: { answers: 20, correct: 15 }, daily: {} };
    const db = await new Promise(r => { const q = indexedDB.open('orbis', 1); q.onsuccess = () => r(q.result); });
    await new Promise(r => { const t = db.transaction('profiles', 'readwrite'); t.objectStore('profiles').put(old); t.oncomplete = r; }); db.close();
  });
  void r;
  await page.reload(); await page.waitForSelector('#journeyBtn');
  await page.click('#chip'); await page.click('.pbtn >> text=Papa'); await page.waitForSelector('#journeyBtn');
  const p = await page.evaluate(() => { const x = window.orbis.profile; return { d: x.days.length, s: Object.keys(x.passport), x: x.xp, b: x.settings.buddy }; });
  assert(p.d === 2 && p.s.join() === 'FRA' && p.x === 900 && p.b === true, 'Übernahme falsch: ' + JSON.stringify(p));
  assert(await page.locator('#dueBtn').count() === 1, 'Auffrischen fehlt');
  await page.click('#dueBtn'); await page.waitForSelector('#qtext');
});

await step('Handy: Puzzle mit dem Finger, nichts ragt heraus', async () => {
  page = await mk({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await enter('Leo');
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(await over() <= 0, 'waagerechtes Scrollen');
  await page.evaluate(() => { const b = document.querySelector('.t-puzzle'); b.click(); });
  await page.locator('.area >> text=Südamerika').tap(); await wait(900);
  const cdp = await page.context().newCDPSession(page);
  console.log('     Teil lag bei x =', Math.round((await page.locator('.piece[data-id=BRA]').boundingBox()).x), 'von 390');
  await page.locator('.piece[data-id=BRA]').scrollIntoViewIfNeeded(); await wait(200);
  const b = await page.locator('.piece[data-id=BRA]').boundingBox(), t = await at('BRA');
  const ev = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const s0 = b; void s0;
  await ev('touchStart', b.x + 40, b.y + 40);
  await ev('touchMove', b.x + 41, b.y + 10); await wait(30);
  for (let i = 1; i <= 8; i++) { await ev('touchMove', b.x + 40 + (t[0] - b.x - 40) * i / 8, b.y + 40 + (t[1] + 46 - b.y - 40) * i / 8); await wait(30); }
  await shot('15-handy-ziehen');
  await ev('touchEnd'); await wait(300);
  assert(await page.locator('.piece[data-id=BRA]').count() === 0, 'Brasilien rastet nicht ein');
  await shot('16-handy-puzzle');
});
await browser.close();
if (errors.length) { console.error('FEHLER:\n' + errors.join('\n')); process.exit(1); }
console.log('Mitmach-Test ok');
