// Browser-Test: Startseite vor dem ersten Profil – jeder Knopf in der Kopfzeile tut etwas Sinnvolles, ohne Fehler.
// Aufruf: node tests/start.mjs   (braucht dist/index.html, also vorher npm run build)
// Version 1.0 – Änderungshistorie:
// 1.0 (2026-12-27) Erstfassung (Fehler aus 0.3.0: Logo, Ebenen, Hell/Dunkel, Profil-Chip und Zahnrad ohne Funktion)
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
const onboarding = () => page.locator('.panel .inp').isVisible();
const errCount = () => errors.length;

// Logo: bleibt bei der Begrüßung
let n = errCount();
await page.click('.brand');
await page.waitForTimeout(300);
check(await onboarding() && errCount() === n, 'Logo: Begrüßung bleibt, kein Fehler');

// Region und 2D-Karte
n = errCount();
await page.selectOption('.topbar select.sel', { index: 1 });
await page.click('#flatBtn');
await page.waitForTimeout(300);
check((await page.textContent('#flatBtn')).includes('3D-Globus') && errCount() === n, '2D-Karte und Region wechseln');
await page.click('#flatBtn');

// Ebenen: Menü geht auf und zu
n = errCount();
await page.click('#layersBtn');
await page.waitForTimeout(300);
check(await page.locator('#layers').isVisible() && errCount() === n, 'Ebenen: Menü öffnet');
if (await page.locator('#layers').isVisible()) {
  await page.click('#layers >> text=Physisch (Relief)');
  await page.click('#layers >> text=Schließen');
  check(!(await page.locator('#layers').isVisible()) && errCount() === n, 'Ebenen: umschalten und schließen');
}

// Hell/Dunkel: Symbol sichtbar, schaltet um
n = errCount();
check(await page.locator('#themeBtn svg').count() > 0, 'Hell/Dunkel: Symbol sichtbar');
const before = await page.evaluate(() => document.documentElement.dataset.theme);
await page.click('#themeBtn');
await page.waitForTimeout(200);
const after = await page.evaluate(() => document.documentElement.dataset.theme);
check(before !== after && errCount() === n, `Hell/Dunkel: schaltet um (${before} → ${after})`);

// Profil-Chip: ohne Profil nicht sichtbar
check(!(await page.locator('#chip').isVisible()), 'Profil-Chip: ohne Profil ausgeblendet');

// Zahnrad: Einstellungen mit Design und Wiederherstellen, Zurück führt zur Begrüßung
n = errCount();
await page.click('.topbar button[aria-label="Einstellungen"]');
await page.waitForTimeout(300);
const txt = await page.textContent('#panel');
check(txt.includes('Einstellungen') && txt.includes('Wiederherstellen') && errCount() === n, 'Zahnrad: Einstellungen mit Wiederherstellen');
await page.click('#panel .phead button[aria-label="Zurück"]').catch(() => {});
await page.waitForTimeout(300);
check(await onboarding() && errCount() === n, 'Einstellungen: Zurück führt zur Begrüßung');

// Taste D wirkt auch ohne Profil
n = errCount();
await page.locator('.globe-canvas').click({ position: { x: 5, y: 5 } }).catch(() => {});
await page.keyboard.press('d');
await page.waitForTimeout(200);
check(await page.evaluate(() => document.documentElement.dataset.theme) === before && errCount() === n, 'Taste D schaltet zurück');
await page.keyboard.press('d');

// Profil anlegen: gewähltes Design bleibt, Chip erscheint
await page.fill('.panel .inp', 'Testkind');
await page.click('text=Los geht’s');
await page.waitForSelector('#journeyBtn');
check(await page.evaluate(() => document.documentElement.dataset.theme) === after, 'Design aus der Begrüßung wird ins Profil übernommen');
check(await page.locator('#chip').isVisible(), 'Profil-Chip: nach dem Anlegen sichtbar');

await browser.close();
for (const e of errors) console.log('Seitenfehler: ' + e);
if (fails.length || errors.length) { console.log(`\n${fails.length} Prüfung(en) fehlgeschlagen, ${errors.length} Seitenfehler`); process.exit(1); }
console.log('\nstart: alles ok');
