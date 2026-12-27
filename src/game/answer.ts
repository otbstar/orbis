// Antwortprüfung für Eintippen: Normalisierung, Tippfehler-Toleranz, Alternativnamen, Verwechslungs-Hinweise.
import type { StufeId, Verdict } from './types';

/** Zwei Normalformen: Umlaute als ae/oe/ue (A) bzw. ohne Akzente (B: ü -> u). */
export function normalizeForms(s: string): [string, string] {
  const base = s
    .toLowerCase()
    .replace(/[’'`´ʻ]/g, '')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/[łđı]/g, m => ({ 'ł': 'l', 'đ': 'd', 'ı': 'i' } as Record<string, string>)[m])
    .replace(/[.,;:!?()"«»„“”]/g, ' ')
    .replace(/[-–—_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const syn = (x: string) => x
    .replace(/\b(saint|sankt|san|st)\b/g, 'st')
    .replace(/\s+/g, ' ')
    .trim();
  const a = syn(base.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .normalize('NFKD').replace(/\p{M}/gu, ''));
  const b = syn(base.normalize('NFKD').replace(/\p{M}/gu, ''));
  return [a, b];
}

export function normalize(s: string): string {
  return normalizeForms(s)[0];
}

/** Levenshtein-Distanz (zeilenweise, O(n·m)). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Erlaubte Abweichungen je Stufe und Wortlänge: [zählt als richtig, zählt als fast]. */
export function tolerance(stufe: StufeId, len: number): [number, number] {
  const base = len <= 4 ? 0 : len <= 7 ? 1 : 2;
  switch (stufe) {
    case 'entdecker': return [base, base + 1];
    case 'fortgeschritten': return [Math.min(base, 1), base + 1];
    case 'profi': return [0, Math.max(base, 1)];
    case 'weltmeister': return [0, Math.min(base, 1)];
  }
}

export interface CheckResult {
  verdict: Verdict;
  /** Die getroffene Schreibweise (bei richtig/fast). */
  matched?: string;
  /** Erklärung bei typischer Verwechslung (z. B. Istanbul statt Ankara). */
  hint?: string;
  distance: number;
}

/**
 * Prüft eine Eingabe gegen erlaubte Antworten.
 * @param accepted alle akzeptierten Schreibweisen (erste = Anzeige)
 * @param hints Verwechslungen mit Erklärung; wird nur bei exakter (normalisierter) Übereinstimmung gemeldet
 */
export function checkAnswer(input: string, accepted: string[], stufe: StufeId, hints: Record<string, string> = {}): CheckResult {
  const [ia, ib] = normalizeForms(input);
  if (!ia) return { verdict: 'wrong', distance: Infinity };
  for (const [k, msg] of Object.entries(hints)) {
    const [ka, kb] = normalizeForms(k);
    if (ia === ka || ib === kb) return { verdict: 'wrong', hint: msg, distance: Infinity };
  }
  let best = { d: Infinity, m: '' };
  for (const acc of accepted) {
    const [aa, ab] = normalizeForms(acc);
    const d = Math.min(levenshtein(ia, aa), levenshtein(ib, ab), levenshtein(ia, ab), levenshtein(ib, aa));
    if (d < best.d) best = { d, m: acc };
  }
  const len = normalizeForms(best.m)[0].length;
  const [ok, almost] = tolerance(stufe, len);
  if (best.d <= ok) return { verdict: 'correct', matched: best.m, distance: best.d };
  if (best.d <= almost) return { verdict: 'almost', matched: best.m, distance: best.d };
  return { verdict: 'wrong', distance: best.d };
}
