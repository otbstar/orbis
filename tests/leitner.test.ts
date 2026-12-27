import { describe, expect, it } from 'vitest';
import { DAY, INTERVALS, isDue, mastery, review } from '../src/game/leitner';
import { levelFromXp, suggestStufe, xpForLevel } from '../src/game/stufen';
import { createProfile, touchStreak, exportJson, parseImport } from '../src/game/profiles';
import { distancePoints, distanceVerdict, Session } from '../src/game/session';

describe('Leitner', () => {
  const t = 1_000_000_000_000;
  it('richtig: Kasten hoch, Intervall passt', () => {
    let s = review(undefined, 3, t);
    expect(s.box).toBe(1);
    expect(s.due).toBe(t + INTERVALS[1] * DAY);
    s = review(s, 3, t);
    s = review(s, 3, t);
    expect(s.box).toBe(3);
    s = review(s, 4, t);
    expect(s.box).toBe(5);
    s = review(s, 3, t);
    expect(s.box).toBe(5);
  });
  it('falsch: zurück in Kasten 1, bald wieder fällig', () => {
    let s = review(review(review(undefined, 3, t), 3, t), 1, t);
    expect(s.box).toBe(1);
    expect(isDue(s, t + 11 * 60_000)).toBe(true);
    expect(s.wrong).toBe(1);
  });
  it('fast: bleibt im Kasten', () => {
    const s = review(review(review(undefined, 3, t), 3, t), 2, t);
    expect(s.box).toBe(2);
  });
  it('protokolliert Noten für FSRS, max. 50', () => {
    let s = review(undefined, 3, t);
    for (let i = 0; i < 60; i++) s = review(s, 3, t + i);
    expect(s.log.length).toBe(50);
    expect(s.log[0].g).toBe(3);
  });
  it('Beherrschung', () => {
    expect(mastery(undefined)).toBe(0);
    expect(mastery(review(undefined, 3, t))).toBeCloseTo(0.2);
  });
});

describe('XP und Stufen', () => {
  it('Level-Kurve', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(xpForLevel(5)).level).toBe(5);
    expect(levelFromXp(xpForLevel(5) - 1).level).toBe(4);
  });
  it('Hochstufen-Vorschlag', () => {
    const good = [{ total: 10, right: 10 }, { total: 10, right: 9 }, { total: 10, right: 10 }];
    expect(suggestStufe('entdecker', good)).toBe('fortgeschritten');
    expect(suggestStufe('weltmeister', good)).toBe(null);
    expect(suggestStufe('profi', [{ total: 10, right: 2 }, { total: 10, right: 3 }, { total: 10, right: 4 }])).toBe('fortgeschritten');
    expect(suggestStufe('profi', good.slice(0, 2))).toBe(null);
  });
});

describe('Profile', () => {
  it('Serie mit Frostschutz', () => {
    const p = createProfile('A', 'profi');
    expect(touchStreak(p, '2026-10-01')).toBe('neu');
    expect(touchStreak(p, '2026-10-01')).toBe('gleich');
    expect(touchStreak(p, '2026-10-02')).toBe('weiter');
    expect(touchStreak(p, '2026-10-04')).toBe('frost');
    expect(p.streak.count).toBe(3);
    expect(touchStreak(p, '2026-10-06')).toBe('reset');
    expect(p.streak.count).toBe(1);
    expect(p.streak.best).toBe(3);
  });
  it('Export/Import rundum', () => {
    const p = createProfile('Bea', 'entdecker');
    p.progress['x'] = review(undefined, 3);
    const back = parseImport(exportJson([p]));
    expect(back[0].name).toBe('Bea');
    expect(back[0].progress['x'].box).toBe(1);
    expect(() => parseImport('{"app":"anders"}')).toThrow();
  });
});

describe('Runde', () => {
  it('falsche Karten werden einmal wiederholt', () => {
    const cards = [{ id: 'a' }, { id: 'b' }] as any;
    const s = new Session('auswahl', cards);
    s.record('wrong', 'x', 1); s.next();
    s.record('correct', 'y', 10); s.next();
    expect(s.done).toBe(false);
    expect(s.isRetry).toBe(true);
    s.record('wrong', 'x', 1); s.next();
    expect(s.done).toBe(true);
    const sum = s.summary();
    expect(sum.total).toBe(2);
    expect(sum.right).toBe(1);
  });
  it('Entfernungspunkte', () => {
    expect(distancePoints(0, 1000)).toBe(100);
    expect(distancePoints(1000, 1000)).toBe(0);
    expect(distancePoints(250, 1000)).toBeGreaterThan(40);
    expect(distanceVerdict(100, 3000)).toBe('almost');
    expect(distanceVerdict(900, 3000)).toBe('wrong');
  });
});
