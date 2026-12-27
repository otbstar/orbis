// Browser-Rauchtest mit Playwright: startet dist/index.html per file://, spielt kurz und macht Screenshots.
// Aufruf: node tests/smoke.mjs [ausgabeordner]
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const out = process.argv[2] ?? 'shots';
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.resolve('dist/index.html');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function run(viewport, theme, tag) {
  const ctx = await browser.newContext({ viewport, colorScheme: theme, deviceScaleFactor: 1, reducedMotion: 'reduce' }); // Software-Rendering: Dauer-Animationen aus
  const page = await ctx.newPage();
  globalThis.lastPage = page;
  page.setDefaultTimeout(90000); // Software-Rendering in CI ist langsam
  page.on('pageerror', e => errors.push(`${tag}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
  await page.goto(url);
  await page.waitForSelector('.panel .inp', { timeout: 20000 });
  await page.fill('.panel .inp', 'Testkind');
  await page.click('text=Entdecker');
  await page.click('text=Los geht’s');
  await page.waitForSelector('#journeyBtn');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${tag}-1-start.png` });

  // Land anklicken (Mitte des Globus) -> Info
  const box = await page.locator('.globe-canvas').boundingBox();
  const pan = await page.locator('#panel').boundingBox();
  if (viewport.width > 760) box.width = pan.x - box.x; // Bedienfeld schwebt über der Bühne
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.62);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${tag}-2-info.png` });

  // Ebenen: physisch, Gradnetz
  await page.click('#layersBtn');
  await page.click('text=Physisch (Relief)');
  await page.click('text=Gradnetz, Äquator, Wende- und Polarkreise');
  await page.click('.popover >> text=Schließen');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${tag}-3-physisch.png` });

  // 2D-Karte
  await page.click('#flatBtn');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/${tag}-4-karte.png` });
  await page.click('#flatBtn');
  await page.waitForTimeout(1600);

  // Runde Auswahl
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Auswahl');
  await page.click('#startBtn');
  await page.waitForSelector('.opt');
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/${tag}-5-frage.png` });
  await page.keyboard.press('1');
  await page.waitForSelector('#nextBtn');
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${out}/${tag}-6-feedback.png` });
  // Rest der Runde schnell durchspielen
  for (let i = 0; i < 40; i++) {
    if (await page.locator('.result').count()) break;
    if (await page.locator('#nextBtn').count()) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); continue; }
    if (await page.locator('.opt:not([disabled])').count()) { await page.keyboard.press(String(1 + (i % 3))); await page.waitForTimeout(400); continue; }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${tag}-7-ergebnis.png` });

  // Wo liegt …?
  await page.click('text=Übersicht');
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Wo liegt');
  await page.click('#startBtn');
  await page.waitForTimeout(1500);
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${tag}-8-wo.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (await page.locator('dialog .btn.primary').count()) await page.click('dialog .btn.primary');

  // Heiß & Kalt
  await page.waitForTimeout(500);
  if (await page.locator('text=Übersicht').count()) await page.click('text=Übersicht');
  await page.click('#practiceBtn');
  await page.click('.mode >> text=Heiß & Kalt');
  await page.click('#startBtn');
  await page.waitForTimeout(1200);
  for (const [fx, fy] of [[0.3, 0.3], [0.6, 0.5], [0.5, 0.6]]) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: `${out}/${tag}-9-heisskalt.png` });

  // Wissens-Globus nach Runde
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (await page.locator('dialog .btn.primary').count()) await page.click('dialog .btn.primary');
  await page.click('#layersBtn');
  await page.click('.popover >> text=Wissens-Globus');
  await page.click('.popover >> text=Schließen');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${tag}-10-wissen.png` });
  if (viewport.width > 760) await page.click('#themeBtn');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${tag}-11-themawechsel.png` });
  const fps = await page.evaluate(async () => {
    const g = window.orbis.globe; let n = 0; const t0 = performance.now();
    return await new Promise(res => { const f = () => { g.view.lon += 0.5; g.request(); n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; f(); });
  });
  console.log(tag, 'Bilder/s (Software-Rendering):', fps.toFixed(1));
  await ctx.close();
}
for (const [vp, th, tag] of [[{ width: 1366, height: 800 }, 'light', 'desktop'], [{ width: 390, height: 844 }, 'dark', 'mobil']]) {
  try { await run(vp, th, tag); } catch (e) { errors.push(`${tag}: ${e.message.split('\n')[0]}`); try { await globalThis.lastPage.screenshot({ path: `${out}/${tag}-fehler.png` }); } catch {} }
}
await browser.close();
if (errors.length) {
  console.error('FEHLER:\n' + errors.join('\n')); process.exit(1); }
console.log('Rauchtest ok');
