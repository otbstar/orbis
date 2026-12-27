// Weltreise, Mitmach-Spiele und Grammatik (0.3)
import { describe, expect, it } from 'vitest';
import pack from '../data/packs/laender-hauptstaedte.json';
import { areaKm2, countryAt, hasCoast, latSpans, mainShape, neighbors, radiusKm, silhouette } from '../src/globe/geo';
import { subsolarPoint } from '../src/globe/sun';
import { SUN_GOALS, antipode, bearingName, landNeighbors, makeClaims, makeScale, makeTrip, quests, shortestPath, type World } from '../src/game/handson';
import { CHAPTERS, chapterDone, chapterIds, completeStation, daysAway, markDay, nextStep, stamp, stationsOf, week } from '../src/game/journey';
import { createProfile, migrate } from '../src/game/profiles';
import { nach, nom, von, zu } from '../src/game/grammar';
import { seeded } from '../src/game/extras';
import type { PackItem } from '../src/game/types';

const items = pack.items as unknown as PackItem[];
const by = new Map(items.map(i => [i.geoId, i])), id = new Map(items.map(i => [i.id, i]));
const w: World = { items, neighbors: g => neighbors().get(g) ?? [], byGeo: g => by.get(g), area: areaKm2, coast: hasCoast, latSpans };
const un = items.filter(i => i.status === 'un');

describe('Weltreise', () => {
  it('alle Etappen-Länder gibt es, mit Form und ohne Dopplung', () => {
    for (const c of CHAPTERS) {
      expect(new Set(c.ids).size).toBe(c.ids.length);
      for (const x of c.ids) { expect(id.has(x), x).toBe(true); expect(mainShape(id.get(x)!.geoId), x).toBeTruthy(); }
    }
    expect(new Set(CHAPTERS.map(c => c.id)).size).toBe(CHAPTERS.length);
  });
  it('jede Länderreise-Etappe hat in jeder Stufe eine Strecke', () => {
    for (const c of CHAPTERS.filter(x => x.third === 'reise')) for (const s of ['entdecker', 'fortgeschritten', 'profi', 'weltmeister'] as const) {
      const t = makeTrip(w, chapterIds(c, { stufe: s }), 2, 3);
      expect(t, c.id + s).toBeTruthy();
      expect(t!.best.length).toBeGreaterThanOrEqual(3);
    }
  });
  it('nächster Schritt: begonnene Etappe zuerst, am Ende null', () => {
    const p = createProfile('x', 'entdecker');
    expect(nextStep(p)!.chapter.id).toBe('nachbarn');
    completeStation(p, CHAPTERS[3], 'entdecken', 5);
    expect(nextStep(p)).toMatchObject({ chapter: { id: 'mittelmeer' }, station: 'puzzle' });
    let whole = 0;
    for (const c of CHAPTERS) for (const k of stationsOf(c)) if (completeStation(p, c, k)) whole++;
    expect(whole).toBe(CHAPTERS.length);
    expect(CHAPTERS.every(c => chapterDone(p, c) === 4)).toBe(true);
    expect(nextStep(p)).toBeNull();
    expect(completeStation(p, CHAPTERS[0], 'finale')).toBe(false);
  });
  it('Woche: Montag bis Sonntag, Tage gehen nie verloren', () => {
    const p = createProfile('x', 'entdecker');
    expect(daysAway(p)).toBeNull();
    markDay(p, '2026-12-20'); markDay(p, '2026-12-21'); markDay(p, '2026-12-21'); markDay(p, '2026-12-27');
    const wk = week(p, new Date(2026, 11, 22, 10));
    expect(wk.days[0].key).toBe('2026-12-21');
    expect(wk.count).toBe(2);
    expect(daysAway(p, new Date(2027, 0, 6))).toBe(10);
    expect(p.days.length).toBe(3);
  });
  it('Stempel nur einmal; kaputte Importdaten werden repariert', () => {
    const p = createProfile('x', 'profi');
    expect(stamp(p, 'FRA')).toBe(true); expect(stamp(p, 'FRA')).toBe(false);
    const q = migrate({ id: 'a', name: 'b', stufe: 'profi', days: ['quatsch', '2026-01-01', 5], passport: { FRA: 'x', DEU: 3 }, journey: [], weekGoal: 99, companion: 'drache', stats: { labs: 'x' } } as any);
    expect(q.days).toEqual(['2026-01-01']); expect(q.passport).toEqual({ DEU: 3 }); expect(q.journey).toEqual({});
    expect(q.weekGoal).toBe(7); expect(q.companion).toBe('pip'); expect(q.stats.labs).toEqual([]);
    expect(q.settings.mapForSearch).toBe(true); // 0.3.3: alte Profile ohne die Einstellung → an
    expect(q.settings.ambient).toBe(true); expect(q.settings.ambientVol).toBe(0.5); // 0.4.0: Geklimper
    expect(migrate({ ...createProfile('v', 'profi'), settings: { ...createProfile('v', 'profi').settings, ambientVol: 7 } }).settings.ambientVol).toBe(0.5); // unsinniger Wert → Vorgabe
    expect(createProfile('y', 'entdecker').settings.mapForSearch).toBe(true);
    expect(migrate({ ...createProfile('z', 'profi'), settings: { ...createProfile('z', 'profi').settings, mapForSearch: false } }).settings.mapForSearch).toBe(false);
  });
});

describe('Mitmach-Spiele', () => {
  it('Fakten: Südsudan ohne Küste, Syrien neben Israel, Kiribati größer als Palau, Uruguay knapp unter halbem Deutschland', () => {
    expect(hasCoast('SDS')).toBe(false); expect(landNeighbors(w, 'ISR')).toContain('SYR');
    expect(areaKm2('KIR')).toBeGreaterThan(areaKm2('PLW')); expect(areaKm2('URY')).toBeLessThan(areaKm2('DEU') / 2);
    expect(countryAt(2.35, 48.85)).toBe('FRA'); expect(countryAt(-150, 64)).toBe('USA'); expect(countryAt(178, 67)).toBe('RUS'); expect(countryAt(-30, 0)).toBeNull(); expect(countryAt(20, -80)).toBe('ATA');
  });
  it('kürzester Weg', () => {
    expect(shortestPath(w, 'PRT', 'DEU')).toEqual(['PRT', 'ESP', 'FRA', 'DEU']);
    expect(shortestPath(w, 'ISL', 'DEU')).toBeNull();
    expect(landNeighbors(w, 'FRA')).not.toContain('BRA');
    expect(landNeighbors(w, 'ZMB')).toContain('BWA');
  });
  it('Behauptungen: Auflösung passt, Verworfenes steht nicht zur Wahl', () => {
    for (let s = 0; s < 60; s++) for (const c of makeClaims(w, un, 8, seeded(s))) {
      if (c.fix) { expect(c.truth).toBe(false); expect(c.fix.options).toContain(c.fix.right); expect(new Set(c.fix.options).size).toBe(3); if (c.kind === 'hauptstadt') expect(c.fix.options.some(o => c.text.endsWith(` ${o}.`))).toBe(false); }
      if (c.kind === 'nachbarn') expect(w.neighbors(c.item.geoId).includes(c.other!.geoId)).toBe(c.truth);
      if (c.kind === 'meer') expect(/liegt am Meer|liegen am Meer/.test(c.text)).toBe(c.truth === hasCoast(c.item.geoId));
      expect(c.explain).not.toMatch(/Infinity|NaN|undefined/);
    }
  });
  it('Schatzsuche: jeder Auftrag ist mit bekannten Ländern lösbar', () => {
    for (let s = 0; s < 40; s++) for (const q of quests(w, seeded(s))) {
      expect(un.filter(i => i.difficulty <= 3 && q.ok(i)).length, q.text).toBeGreaterThanOrEqual(2);
      expect(un.some(i => !q.ok(i))).toBe(true);
      for (const i of un) expect(q.why(i).length).toBeGreaterThan(10);
    }
  });
  it('Sonne: jedes Ziel ist mit den Reglern erreichbar', () => {
    for (const g of SUN_GOALS) {
      let n = 0;
      for (let d = 0; d < 365; d += 2) for (let h = 0; h < 24; h += 0.5) if (g.ok(subsolarPoint(new Date(Date.UTC(2026, 0, 1 + d) + h * 3600_000)))) n++;
      expect(n, g.id).toBeGreaterThan(5);
    }
  });
  it('Waage: lösbar; Antipode und Himmelsrichtung', () => {
    const s = makeScale(w, un.filter(i => i.difficulty <= 2 && areaKm2(i.geoId) > 250_000), un.filter(i => i.difficulty <= 3), seeded(1))!;
    expect(Math.abs(s.solution.reduce((a, i) => a + areaKm2(i.geoId), 0) / areaKm2(s.target.geoId) - 1)).toBeLessThan(0.05);
    expect(antipode(10, 51)).toEqual([-170, -51]);
    expect(bearingName([0, 0], [10, 0])).toBe('Osten'); expect(bearingName([10, 50], [10, 40])).toBe('Süden'); expect(bearingName([175, 0], [-175, 0])).toBe('Osten');
  });
  it('jedes Land hat eine Silhouette und eine Größe', () => { for (const i of items) { expect(silhouette(i.geoId).length, i.id).toBeGreaterThan(10); expect(radiusKm(i.geoId)).toBeGreaterThanOrEqual(0); expect(areaKm2(i.geoId), i.id).toBeGreaterThan(0.4); } });
});

describe('Ländernamen im Satz', () => {
  const g = (x: string) => id.get(x)!;
  it('Artikel und Fälle', () => {
    expect(von(g('UKR'))).toBe('von der Ukraine'); expect(von(g('IRN'))).toBe('vom Iran'); expect(von(g('FRA'))).toBe('von Frankreich');
    expect(nach(g('CHE'))).toBe('in die Schweiz'); expect(nach(g('NLD'))).toBe('in die Niederlande'); expect(zu(g('GBR'))).toBe('zum Vereinigten Königreich');
    expect(zu(g('USA'))).toBe('zu den Vereinigten Staaten'); expect(nom(g('PSE'))).toBe('die Palästinensischen Gebiete');
  });
});
