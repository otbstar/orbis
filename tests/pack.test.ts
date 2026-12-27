// Schema-Validierung des Länderpakets und Abgleich mit den Geodaten.
import { describe, expect, it } from 'vitest';
import pack from '../data/packs/laender-hauptstaedte.json';
import topo from '../src/data/geo/countries-1.json';
import { cardsOf, distractors, matches, pickCards } from '../src/game/cards';
import { equalEarth, unEqualEarth, sphere, unsphere } from '../src/globe/geo';
import type { Pack } from '../src/game/types';

const P = pack as unknown as Pack;
const REG = new Set(['europa', 'nordamerika', 'mittelamerika', 'suedamerika', 'afrika', 'nahost', 'asien', 'ozeanien', 'arktis']);
const geoIds = new Set((topo as any).objects.countries.geometries.map((g: any) => g.properties.id));

describe('Länderpaket', () => {
  it('193 UN-Mitglieder + Sonderfälle', () => {
    expect(P.items.filter(i => i.status === 'un').length).toBe(193);
    expect(new Set(P.items.map(i => i.id)).size).toBe(P.items.length);
  });
  it.each(P.items.map(i => [i.id, i] as const))('%s ist vollständig', (_, i) => {
    expect(i.name.de.length).toBeGreaterThan(1);
    expect(i.name.en.length).toBeGreaterThan(1);
    expect(geoIds.has(i.geoId)).toBe(true);
    expect(i.regions.length).toBeGreaterThan(0);
    for (const r of i.regions) expect(REG.has(r)).toBe(true);
    expect(i.difficulty).toBeGreaterThanOrEqual(1);
    expect(i.difficulty).toBeLessThanOrEqual(5);
    if (i.status !== 'territory') expect(i.capitals.length).toBeGreaterThan(0);
    for (const c of i.capitals) {
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180);
      expect(c.name.de.length).toBeGreaterThan(1);
    }
    if (i.status !== 'un') expect(i.note).toBeTruthy();
  });
  it('bekannte Fakten (Stand 10/2026)', () => {
    const cap = (id: string) => P.items.find(i => i.id === id)!.capitals.map(c => c.name.de);
    expect(cap('DEU')).toEqual(['Berlin']);
    expect(cap('KAZ')).toEqual(['Astana']);
    expect(cap('BDI')).toEqual(['Gitega']);
    expect(cap('GNQ')).toEqual(['Ciudad de la Paz']);
    expect(cap('IDN')).toEqual(['Jakarta']);
    expect(cap('EGY')).toEqual(['Kairo']);
    expect(cap('ZAF')).toHaveLength(3);
    expect(cap('BOL')).toEqual(['Sucre', 'La Paz']);
    expect(cap('UKR')).toEqual(['Kyjiw']);
    expect(P.items.find(i => i.id === 'NRU')!.name.de).toBe('Naoero');
  });
});

describe('Karten', () => {
  const cards = cardsOf(P);
  it('sechs Richtungen je Land inkl. Flaggen (Westsahara ohne Hauptstadt-Karten)', () => {
    expect(cards.length).toBe(P.items.length * 6 - 2);
  });
  it('jedes Land hat Flagge und zwei Fakten', () => {
    for (const i of P.items) {
      expect(i.iso2, i.id).toMatch(/^[A-Z]{2}$/);
      expect(i.trivia?.length, i.id).toBe(2);
      for (const t of i.trivia!) expect(t.length).toBeLessThanOrEqual(160);
    }
  });
  it('Filter und Auswahl', () => {
    const f = { dirs: ['c2k' as const], regions: ['europa' as const], maxDifficulty: 2, includeSpecial: false };
    const pool = cards.filter(c => matches(c, f));
    expect(pool.every(c => c.item.regions.includes('europa') && c.dir === 'c2k')).toBe(true);
    const picked = pickCards(cards, f, {}, 10, 'gemischt');
    expect(picked.length).toBe(10);
    expect(new Set(picked.map(c => c.id)).size).toBe(10);
  });
  it('Ablenker sind verschieden und plausibel', () => {
    const de = P.items.find(i => i.id === 'DEU')!;
    const nb = new Map([['DEU', ['POL', 'FRA', 'AUT']]]);
    const d = distractors(de, P.items, nb, 5, 3);
    expect(d.length).toBe(5);
    expect(d.some(x => x.id === 'DEU')).toBe(false);
    expect(new Set(d.map(x => x.id)).size).toBe(5);
  });
});

describe('Projektionen', () => {
  it('Equal Earth hin und zurück', () => {
    for (const [lon, lat] of [[0, 0], [13.4, 52.5], [-70, -33], [179, 80]]) {
      const [x, y] = equalEarth(lon, lat);
      const back = unEqualEarth(x, y)!;
      expect(back[0]).toBeCloseTo(lon, 4);
      expect(back[1]).toBeCloseTo(lat, 4);
    }
  });
  it('Kugel hin und zurück', () => {
    const [x, y, z] = sphere(-122, 37);
    const [lon, lat] = unsphere(x, y, z);
    expect(lon).toBeCloseTo(-122, 6);
    expect(lat).toBeCloseTo(37, 6);
  });
});
