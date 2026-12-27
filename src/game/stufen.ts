// Schwierigkeitsstufen und XP/Level.
import type { StufeId } from './types';

export interface StufeDef {
  id: StufeId;
  name: string;
  short: string;
  maxDifficulty: number;
  mcOptions: number;
  roundLength: number;
  /** Entfernung in km, ab der „Wo liegt …?“ 0 Punkte gibt. */
  kmZero: number;
  hotColdTries: number;
  /** Hilfen: Anfangsbuchstabe zeigen, Region beim Suchen hervorheben. */
  hints: boolean;
  /** Sekunden pro Frage, 0 = ohne Zeitlimit. */
  timer: number;
}

export const STUFEN: StufeDef[] = [
  { id: 'entdecker', name: 'Entdecker', short: 'ab 8 Jahren, große und bekannte Länder', maxDifficulty: 2, mcOptions: 3, roundLength: 8, kmZero: 3000, hotColdTries: 8, hints: true, timer: 0 },
  { id: 'fortgeschritten', name: 'Fortgeschritten', short: 'die meisten Länder, etwas Toleranz', maxDifficulty: 3, mcOptions: 4, roundLength: 10, kmZero: 2200, hotColdTries: 6, hints: true, timer: 0 },
  { id: 'profi', name: 'Profi', short: 'fast alle Länder, genauer tippen', maxDifficulty: 4, mcOptions: 6, roundLength: 15, kmZero: 1500, hotColdTries: 5, hints: false, timer: 0 },
  { id: 'weltmeister', name: 'Weltmeister', short: 'alle inkl. Kleinstaaten, streng, mit Zeit', maxDifficulty: 5, mcOptions: 6, roundLength: 20, kmZero: 1000, hotColdTries: 4, hints: false, timer: 20 },
];

export function stufe(id: StufeId): StufeDef {
  return STUFEN.find(s => s.id === id) ?? STUFEN[1];
}

/** Gesamt-XP, die für Level n nötig sind (Level 1 = 0 XP). */
export function xpForLevel(n: number): number {
  return Math.round(100 * Math.pow(n - 1, 1.6));
}

export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const base = xpForLevel(level);
  return { level, into: xp - base, need: xpForLevel(level + 1) - base };
}

export const MODE_XP = { karten: 0.5, auswahl: 1, tippen: 1.6, wo: 1.3, heisskalt: 1.1, detektiv: 1.3, flug: 1.0 } as const;

export function xpFor(verdict: 'correct' | 'almost' | 'wrong', difficulty: number, mode: keyof typeof MODE_XP): number {
  if (verdict === 'wrong') return 1;
  const v = 10 * (1 + (difficulty - 1) * 0.25) * MODE_XP[mode];
  return Math.round(verdict === 'almost' ? v / 2 : v);
}

/** Vorschlag zum Hoch-/Runterstufen anhand der letzten drei Runden. */
export function suggestStufe(current: StufeId, recent: { total: number; right: number }[]): StufeId | null {
  if (recent.length < 3) return null;
  const last = recent.slice(-3);
  const rate = last.reduce((a, r) => a + r.right, 0) / Math.max(1, last.reduce((a, r) => a + r.total, 0));
  const i = STUFEN.findIndex(s => s.id === current);
  if (rate >= 0.9 && i < STUFEN.length - 1) return STUFEN[i + 1].id;
  if (rate <= 0.4 && i > 0) return STUFEN[i - 1].id;
  return null;
}
