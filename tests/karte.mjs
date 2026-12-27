// Browser-Test: Weltweite Suchaufgaben (Schatzsuche) wechseln auf die flache Karte und danach zurück.
// Aufruf: node tests/karte.mjs   (braucht dist/index.html, also vorher npm run build)
// Version 1.0 – Änderungshistorie:
// 1.0 (2026-12-27) Erstfassung (Einstellung „Suchaufgaben auf der flachen Karte“, 0.3.3)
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
const flat = () => page.evaluate(() => window.orbis.globe.isFlat);
const quit = async () => { await page.click('.qhead button[aria-label="Beenden"]'); await page.waitForTimeout(300); };

check(await page.evaluate(() => window.orbis.profile.settings.mapForSearch === true), 'Neues Profil: Einstellung ist an');

// Schatzsuche vom Globus aus: flache Karte, Hinweis, danach zurück
await page.evaluate(() => window.orbis.startHunt());
await page.waitForTimeout(300);
check(await flat(), 'Schatzsuche: flache Karte');
check((await page.textContent('#panel')).includes('ganze Welt auf einmal'), 'Schatzsuche: Hinweis zur flachen Karte');
check((await page.textContent('#flatBtn')).includes('3D-Globus'), 'Knopf oben zeigt „3D-Globus“');
await quit();
check(!(await flat()), 'Nach dem Beenden: wieder Globus');

// War die Karte schon flach, bleibt sie flach
await page.evaluate(() => window.orbis.toggleFlat());
await page.evaluate(() => window.orbis.startHunt());
await page.waitForTimeout(300);
check(await flat() && !(await page.textContent('#panel')).includes('ganze Welt auf einmal'), 'Schon flach: bleibt flach, kein Hinweis');
await quit();
check(await flat(), 'Nach dem Beenden: weiter flach');
await page.evaluate(() => window.orbis.toggleFlat());

// Spieler wechselt während der Suche selbst zum Globus: kein Zurückspringen beim Beenden
await page.evaluate(() => window.orbis.startHunt());
await page.waitForTimeout(300);
await page.click('#flatBtn');
await quit();
check(!(await flat()), 'Selbst zurückgewechselt: Globus bleibt');

// Einstellung aus: Globus bleibt
await page.click('.topbar button[aria-label="Einstellungen"]');
await page.click('text=Suchaufgaben auf der flachen Karte');
await page.waitForTimeout(300);
check(await page.evaluate(() => window.orbis.profile.settings.mapForSearch === false), 'Einstellung lässt sich abschalten');
await page.evaluate(() => window.orbis.startHunt());
await page.waitForTimeout(300);
check(!(await flat()), 'Einstellung aus: Schatzsuche auf dem Globus');
await quit();

// Alte Profile ohne die Einstellung: Unit-Test in tests/reise.test.ts (migrate)

await browser.close();
for (const e of errors) console.log('Seitenfehler: ' + e);
if (fails.length || errors.length) { console.log(`\n${fails.length} Prüfung(en) fehlgeschlagen, ${errors.length} Seitenfehler`); process.exit(1); }
console.log('\nkarte: alles ok');
