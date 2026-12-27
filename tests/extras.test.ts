import { describe, expect, it } from 'vitest';
import pack from '../data/packs/laender-hauptstaedte.json';
import flags from '../src/data/flags.json';
import landmarks from '../src/data/landmarks.json';
import { cardsOf } from '../src/game/cards';
import { BADGES, Placement, awardBadges, dailyCards, detectiveHints, seeded } from '../src/game/extras';
import { createProfile } from '../src/game/profiles';
import { subsolarPoint } from '../src/globe/sun';
import { areaKm2, countryById, flightRoute, hasCoast, rotateGeometry } from '../src/globe/geo';
import { geoArea, geoCentroid } from 'd3-geo';
import type { Pack } from '../src/game/types';

const P = pack as unknown as Pack;
const cards = cardsOf(P);

describe('Tageschallenge', () => {
  it('gleiche Fragen für alle am selben Tag, andere am nächsten Tag', () => {
    const a = dailyCards(cards, '2026-11-01').map(c => c.id);
    const b = dailyCards(cards, '2026-11-01').map(c => c.id);
    const c = dailyCards(cards, '2026-11-02').map(c => c.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.length).toBe(10);
    expect(new Set(dailyCards(cards, '2026-11-01').map(c => c.item.id)).size).toBe(10);
  });
  it('Zufall mit Startwert ist reproduzierbar', () => {
    const r1 = seeded(42), r2 = seeded(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
  });
});

describe('Einstufungstest', () => {
  it('Treppenverfahren steigt bei richtigen Antworten', () => {
    const pl = new Placement(15);
    for (let i = 0; i < 15; i++) { const c = pl.next(cards)!; pl.answer(c.item.difficulty, true); }
    expect(pl.done).toBe(true);
    expect(pl.result()).toBeGreaterThanOrEqual(4);
    expect(pl.stufe()).toMatch(/profi|weltmeister/);
  });
  it('Anfänger landet bei Entdecker; Vormerken nur bei sicherer Stufe', () => {
    const pl = new Placement(15);
    for (let i = 0; i < 15; i++) { const c = pl.next(cards)!; pl.answer(c.item.difficulty, false); }
    expect(pl.stufe()).toBe('entdecker');
    const p = createProfile('x', 'entdecker');
    expect(pl.apply(p, cards)).toBe(0);
  });
  it('vorgemerkte Karten landen in Kasten 2', () => {
    const pl = new Placement(15);
    for (let i = 0; i < 15; i++) { const c = pl.next(cards)!; pl.answer(c.item.difficulty, c.item.difficulty <= 3); }
    const p = createProfile('x', 'profi');
    const n = pl.apply(p, cards);
    expect(n).toBeGreaterThan(0);
    expect(Object.values(p.progress).every(s => s.box === 2)).toBe(true);
  });
});

describe('Detektiv', () => {
  it('liefert Hinweise ohne den Ländernamen zu verraten', () => {
    for (const id of ['DEU', 'BOL', 'JPN', 'AUS', 'NPL']) {
      const it = P.items.find(i => i.id === id)!;
      const hs = detectiveHints(it, { neighbors: [], coast: hasCoast(it.geoId), centroid: geoCentroid(countryById(it.geoId)!) as [number, number], areaKm2: areaKm2(it.geoId) }, () => 'X', () => 0);
      expect(hs.length).toBeGreaterThanOrEqual(5);
      for (const hint of hs.slice(0, -1)) expect(hint.includes(it.name.de)).toBe(false);
    }
  });
  it('Küste: Bolivien und Nepal ohne, Deutschland mit', () => {
    expect(hasCoast('BOL')).toBe(false);
    expect(hasCoast('NPL')).toBe(false);
    expect(hasCoast('DEU')).toBe(true);
  });
});

describe('Abzeichen', () => {
  it('erste Runde und Serie', () => {
    const p = createProfile('x', 'profi');
    p.stats.rounds = 1;
    p.days = ['2026-01-01', '2026-01-05', '2026-02-01']; // Pausen zählen nicht gegen einen
    const got = awardBadges(p, { cards, volcanoCount: 20, landmarkCount: 32 });
    expect(got.map(b => b.id)).toEqual(expect.arrayContaining(['erste-runde', 'serie-3']));
    expect(awardBadges(p, { cards, volcanoCount: 20, landmarkCount: 32 })).toEqual([]);
    expect(new Set(BADGES.map(b => b.id)).size).toBe(BADGES.length);
  });
});

describe('Sonne', () => {
  it('Sommersonnenwende: Sonne über dem nördlichen Wendekreis', () => {
    const s = subsolarPoint(new Date('2026-06-21T12:00:00Z'));
    expect(s.lat).toBeCloseTo(23.44, 0);
    expect(Math.abs(s.lon)).toBeLessThan(2);
  });
  it('Wintersonnenwende und Uhrzeit', () => {
    const s = subsolarPoint(new Date('2026-12-21T00:00:00Z'));
    expect(s.lat).toBeCloseTo(-23.44, 0);
    expect(Math.abs(Math.abs(s.lon) - 180)).toBeLessThan(2);
    const e = subsolarPoint(new Date('2026-03-20T06:00:00Z'));
    expect(Math.abs(e.lat)).toBeLessThan(0.6);
    expect(e.lon).toBeGreaterThan(85);
  });
});

describe('Wahre Größe und Flugroute', () => {
  it('Drehen erhält die Fläche', () => {
    const f = countryById('GRL')!;
    const moved = rotateGeometry(f.geometry, geoCentroid(f) as [number, number], [20, 0]);
    expect(geoArea(moved as any)).toBeCloseTo(geoArea(f), 6);
    const c = geoCentroid({ type: 'Feature', properties: {}, geometry: moved } as any);
    expect(c[0]).toBeCloseTo(20, 0);
    expect(c[1]).toBeCloseTo(0, 0);
  });
  it('Frankfurt–Tokio überfliegt Russland', () => {
    const r = flightRoute([8.68, 50.11], [139.69, 35.68]);
    expect(r.crossed).toContain('RUS');
    expect(r.crossed[0]).toBe('DEU');
  });
});

describe('Daten', () => {
  it('Flaggen für alle Länder vorhanden', () => {
    for (const i of P.items) expect((flags as Record<string, string>)[i.iso2!], i.id).toMatch(/^<svg/);
  });
  it('Wahrzeichen gültig', () => {
    expect(landmarks.length).toBeGreaterThanOrEqual(30);
    for (const l of landmarks as any[]) {
      expect(Math.abs(l.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(l.lon)).toBeLessThanOrEqual(180);
      expect(l.fact.length).toBeLessThanOrEqual(160);
    }
  });
});
