// Wiederholung nach Lernkurve: Leitner-System mit 5 Kästen.
// Jede Abfrage wird zusätzlich als Note 1..4 protokolliert, damit später FSRS übernehmen kann.
import type { CardState, Grade, Verdict } from './types';

export const DAY = 86_400_000;
/** Wartezeit in Tagen je Kasten (Index = Kasten). Kasten 0 = neu. */
export const INTERVALS = [0, 1, 2, 5, 12, 30];
export const MAX_BOX = 5;

export function newState(): CardState {
  return { box: 0, due: 0, seen: 0, right: 0, wrong: 0, last: 0, log: [] };
}

export function verdictToGrade(v: Verdict): Grade {
  return v === 'correct' ? 3 : v === 'almost' ? 2 : 1;
}

/** Neue Kartenposition nach einer Antwort. */
export function review(s: CardState | undefined, grade: Grade, now = Date.now()): CardState {
  const st: CardState = s ? { ...s, log: [...s.log] } : newState();
  let box = st.box;
  if (grade === 1) box = 1;
  else if (grade === 2) box = Math.max(1, box);             // fast: bleibt (neu -> Kasten 1)
  else if (grade === 3) box = Math.min(MAX_BOX, box + 1);
  else box = Math.min(MAX_BOX, box + 2);                    // sehr leicht: zwei Kästen weiter
  st.box = box;
  st.seen++;
  if (grade >= 3) st.right++;
  if (grade === 1) st.wrong++;
  st.last = now;
  // Falsch beantwortete Karten kommen in derselben Sitzung/kurz danach wieder (10 min).
  st.due = grade === 1 ? now + 10 * 60_000 : now + INTERVALS[box] * DAY;
  st.log.push({ t: now, g: grade });
  if (st.log.length > 50) st.log.splice(0, st.log.length - 50);
  return st;
}

export function isDue(s: CardState | undefined, now = Date.now()): boolean {
  return !!s && s.box > 0 && s.due <= now;
}

/** Beherrschung 0..1 einer Karte (0 = unbekannt). */
export function mastery(s: CardState | undefined): number {
  if (!s || s.seen === 0) return 0;
  return s.box / MAX_BOX;
}
