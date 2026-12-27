// Browser-Test: Hintergrund-Geklimper – Start nach der ersten Bedienung, Knopf, Einstellungen, Stimmung, Pegel.
// Aufruf: node tests/klang.mjs   (braucht dist/index.html, also vorher npm run build)
// Version 1.0 – Änderungshistorie:
// 1.0 (2026-12-27) Erstfassung (0.4.0)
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
const st = () => page.evaluate(() => window.orbis.test.ambientState());

let s = await st();
check(!s.unlocked && !s.running && s.enabled, 'Vor der ersten Bedienung: an, aber noch stumm (Browser-Regel)');
check(await page.locator('#musicBtn svg').count() > 0, 'Lautsprecher-Knopf oben sichtbar');

// erste Bedienung auf der Startseite → Geklimper läuft
await page.click('.panel h2');
await page.waitForTimeout(1800);
s = await st();
check(s.unlocked && s.running && s.scheduled > 0 && s.mood === 'ruhig', `Nach dem ersten Klick: läuft auf der Startseite (${s.scheduled} Noten geplant)`);

// Knopf oben: aus und wieder an
await page.click('#musicBtn');
s = await st();
check(!s.enabled && s.gain === 0 && (await page.getAttribute('#musicBtn', 'aria-pressed')) === 'false', 'Knopf: aus');
const n0 = s.scheduled; await page.waitForTimeout(1200);
check((await st()).scheduled === n0, 'Aus: keine neuen Noten');
await page.click('#musicBtn');
check((await st()).enabled && (await page.getAttribute('#musicBtn', 'aria-pressed')) === 'true', 'Knopf: wieder an');

// Einstellungen vor dem ersten Profil
await page.click('.topbar button[aria-label="Einstellungen"]');
await page.waitForSelector('#ambientVol');
await page.evaluate(() => { const r = document.getElementById('ambientVol'); r.value = '20'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); });
await page.waitForTimeout(200);
check(Math.abs((await st()).volume - 0.2) < 1e-9, 'Startseiten-Einstellungen: Lautstärke 20 %');
await page.click('#ambientChk');
check(!(await st()).enabled, 'Startseiten-Einstellungen: ausschalten');
await page.click('#ambientChk');
check((await st()).enabled, 'Startseiten-Einstellungen: einschalten');
await page.click('#panel .phead button[aria-label="Zurück"]');

// Profil anlegen: Wahl wird übernommen
await page.fill('.panel .inp', 'Testkind');
await page.click('text=Los geht’s');
await page.waitForSelector('#journeyBtn');
const set = await page.evaluate(() => window.orbis.profile.settings);
check(set.ambient === true && Math.abs(set.ambientVol - 0.2) < 1e-9, 'Neues Profil übernimmt an/aus und Lautstärke');

// während einer Übung leiser, danach wieder normal
await page.evaluate(() => window.orbis.startHunt());
await page.waitForTimeout(300);
s = await st();
check(s.mood === 'spiel' && s.gain < 0.55 * 0.2 + 1e-9, 'Übung: Stimmung „spiel“, leiser');
await page.click('.qhead button[aria-label="Beenden"]');
await page.waitForTimeout(300);
check((await st()).mood === 'ruhig', 'Nach der Übung: wieder „ruhig“');

// Profil-Einstellungen: Regler speichert
await page.click('.topbar button[aria-label="Einstellungen"]');
await page.waitForSelector('#ambientVol');
await page.evaluate(() => { const r = document.getElementById('ambientVol'); r.value = '70'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); });
await page.waitForTimeout(300);
check(Math.abs((await page.evaluate(() => window.orbis.profile.settings.ambientVol)) - 0.7) < 1e-9 && Math.abs((await st()).volume - 0.7) < 1e-9, 'Profil-Einstellungen: Lautstärke 70 % gespeichert');
await page.click('#musicBtn');
check((await page.evaluate(() => window.orbis.profile.settings.ambient)) === false, 'Knopf oben speichert im Profil');

// Pegel: leise, aber hörbar, keine Übersteuerung (Offline-Rendering, 10 s bei 100 %)
const lv = await page.evaluate(async () => {
  const sr = 44100, c = new OfflineAudioContext(2, sr * 10, sr);
  window.orbis.test.renderTo(c, 10, 'ruhig', 1);
  const b = await c.startRendering(); let peak = 0, sum = 0; const d = b.getChannelData(0);
  for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
  return { peak, rms: Math.sqrt(sum / d.length) };
});
check(lv.peak > 0.03 && lv.peak < 0.5 && lv.rms > 0.003, `Pegel bei 100 %: Spitze ${lv.peak.toFixed(3)}, RMS ${(20 * Math.log10(lv.rms)).toFixed(1)} dBFS`);

await browser.close();
for (const e of errors) console.log('Seitenfehler: ' + e);
if (fails.length || errors.length) { console.log(`\n${fails.length} Prüfung(en) fehlgeschlagen, ${errors.length} Seitenfehler`); process.exit(1); }
console.log('\nklang: alles ok');
