// Browser-Test der Zusatzfunktionen (0.2): Einstufung, Tageschallenge, Detektiv, Flugreise, Flaggen,
// Duell, Abzeichen, Wahre Größe, Tag & Nacht. Aufruf: node tests/features.mjs [ausgabeordner]
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
const out = process.argv[2] ?? 'shots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, reducedMotion: 'reduce' });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = n => page.screenshot({ path: `${out}/f-${n}.png` });
const wait = ms => page.waitForTimeout(ms);
const box = async () => page.locator('.globe-canvas').boundingBox();
/** Runde mit Auswahl/Globus-Klicks durchspielen */
async function playThrough(max = 60, pick = '1') {
  for (let i = 0; i < max; i++) {
    if (await page.locator('.result').count()) return true;
    if (await page.locator('#nextBtn').count()) { await page.click('#nextBtn'); await wait(250); continue; }
    if (await page.locator('.opt:not([disabled])').count()) { await page.locator('.opt:not([disabled])').first().click(); await wait(250); continue; }
    if (await page.locator('text=Weiß ich nicht').count()) { await page.click('text=Weiß ich nicht'); await wait(250); continue; }
    if (await page.locator('text=Zeig es mir').count()) { await page.click('text=Zeig es mir'); await wait(250); continue; }
    await wait(300);
  }
  return !!(await page.locator('.result').count());
}
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { errors.push(name + ': ' + e.message.split('\n')[0]); console.log('FAIL', name); await shot('fehler-' + name.replace(/\W+/g, '_')); } };

await page.goto('file://' + path.resolve('dist/index.html'));
await page.waitForSelector('.panel .inp');

await step('Onboarding mit Einstufungstest', async () => {
  await page.fill('.panel .inp', 'Papa');
  await page.click('text=Danach Einstufungstest machen');
  await page.click('button:text-is("Los geht’s")');
  await page.waitForSelector('.qtext');
  await shot('01-einstufung');
  if (!(await playThrough(80))) throw new Error('Einstufung nicht beendet');
  await page.waitForSelector('text=Einstufung fertig');
  await shot('02-einstufung-ergebnis');
  await page.click('text=Übersicht');
});

await step('Tageschallenge', async () => {
  await page.click('.daily');
  await page.waitForSelector('.qtext');
  await shot('03-tageschallenge');
  if (!(await playThrough())) throw new Error('nicht beendet');
  await page.waitForSelector('text=Heute in der Familie');
  await shot('04-tageschallenge-ergebnis');
  await page.click('text=Übersicht');
  await page.waitForSelector('.daily.done');
});

await step('Detektiv', async () => {
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Detektiv');
  await page.click('#startBtn');
  await page.waitForSelector('.hints li');
  await page.keyboard.press('h'); await page.keyboard.press('h');
  await wait(300);
  if ((await page.locator('.hints li').count()) < 3) throw new Error('Hinweise fehlen');
  await shot('05-detektiv');
  if (!(await playThrough())) throw new Error('nicht beendet');
  await page.click('text=Übersicht');
});

await step('Flugreise', async () => {
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Flugreise');
  await page.selectOption('select[aria-label="Anzahl Fragen"]', '5');
  await page.click('#startBtn');
  await page.waitForSelector('.opt');
  await wait(1500);
  await shot('06-flug');
  await page.locator('.opt:not([disabled])').first().click({ timeout: 20000 });
  await page.waitForSelector('#nextBtn');
  await wait(800);
  await shot('07-flug-aufloesung');
  if (!(await playThrough())) throw new Error('nicht beendet');
  await page.click('text=Übersicht');
});

await step('Flaggen', async () => {
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Auswahl');
  // Chips sind Labels mit unsichtbarer Checkbox – direkt die Checkbox setzen
  await page.locator('label.chipcheck', { hasText: 'Land → Flagge' }).locator('input').check({ force: true });
  await page.locator('label.chipcheck', { hasText: 'Land → Hauptstadt' }).locator('input').uncheck({ force: true });
  await page.click('#startBtn');
  await page.waitForSelector('.optflag');
  await shot('08-flaggen');
  if (!(await playThrough())) throw new Error('nicht beendet');
  await page.click('text=Übersicht');
});

await step('Duell', async () => {
  await page.click('#duelBtn');
  await page.click('text=Neues Profil');
  await page.fill('.panel .inp', 'Kind');
  await page.click('.stufe >> text=Entdecker');
  await page.click('button:text-is("Los geht’s")');
  await wait(500);
  await page.click('#duelBtn');
  await page.click('text=Duell starten');
  await page.waitForSelector('.duelbar');
  await shot('09-duell');
  if (!(await playThrough())) throw new Error('nicht beendet');
  await shot('10-duell-ergebnis');
  await page.click('text=Übersicht');
});

await step('Abzeichen', async () => {
  await page.click('#badgeBtn');
  await page.waitForSelector('.badgegrid');
  if (!(await page.locator('.badgecard.on').count())) throw new Error('keine Abzeichen verdient');
  await shot('11-abzeichen');
  await page.click('[aria-label="Zurück"]');
});

await step('Wahre Größe', async () => {
  await page.click('.t-size');
  await wait(600);
  const b = await box();
  await page.mouse.click(b.x + b.width * 0.33, b.y + b.height * 0.6);
  await wait(1200);
  await shot('12-wahre-groesse');
  await page.click('[aria-label="Zurück"]');
});

await step('Tag und Nacht', async () => {
  await page.click('#daynightBtn');
  await wait(800);
  await page.selectOption('select[aria-label="Jahreszeit"]', 'juni');
  await wait(800);
  await page.mouse.click(50, 790);
  await wait(500);
  await shot('13-tag-nacht');
});

await step('Wahrzeichen anklicken', async () => {
  await page.evaluate(() => window.orbis.globe.flyTo(2.3, 48.8, 4, 1));
  await wait(800);
  const lm = page.locator('.mk.landmark').first();
  await lm.click({ force: true });
  await wait(400);
  await shot('14-wahrzeichen');
});

await browser.close();
if (errors.length) { console.error('FEHLER:\n' + errors.join('\n')); process.exit(1); }
console.log('Funktionstest ok');
