// Ablauf einer Runde: Warteschlange, Ergebnisse, falsche Karten einmal am Ende wiederholen.
import type { Card, Verdict } from './types';

export type ModeId = 'karten' | 'auswahl' | 'tippen' | 'wo' | 'heisskalt' | 'detektiv' | 'flug';

export const MODES: { id: ModeId; name: string; icon: string; desc: string; dirs: Card['dir'][] }[] = [
  { id: 'karten', name: 'Karteikarten', icon: 'cards', desc: 'Umdrehen und selbst bewerten', dirs: ['c2k', 'k2c', 'name', 'loc', 'f2c', 'c2f'] },
  { id: 'auswahl', name: 'Auswahl', icon: 'list', desc: 'Aus mehreren Antworten die richtige wählen', dirs: ['c2k', 'k2c', 'name', 'f2c', 'c2f'] },
  { id: 'tippen', name: 'Eintippen', icon: 'keyboard', desc: 'Antwort selbst schreiben – kleine Tippfehler sind okay', dirs: ['c2k', 'k2c', 'name', 'f2c'] },
  { id: 'wo', name: 'Wo liegt …?', icon: 'pin', desc: 'Auf dem Globus zeigen – je näher, desto mehr Punkte', dirs: ['loc'] },
  { id: 'heisskalt', name: 'Heiß & Kalt', icon: 'thermo', desc: 'Suchen mit Hinweisen: wärmer oder kälter?', dirs: ['loc'] },
  { id: 'detektiv', name: 'Detektiv', icon: 'search', desc: 'Wer bin ich? Hinweis für Hinweis – je früher, desto mehr Punkte', dirs: ['name'] },
  { id: 'flug', name: 'Flugreise', icon: 'plane', desc: 'Flieg um die Welt: Über welches Land geht die Reise?', dirs: ['name'] },
];

export interface Attempt { card: Card; verdict: Verdict; answer: string; xp: number; retry: boolean; km?: number; points?: number }

export class Session {
  readonly mode: ModeId;
  private queue: Card[];
  private retried = new Set<string>();
  readonly attempts: Attempt[] = [];
  total: number;
  index = 0;

  /** keine Wiederholung falscher Karten am Ende (Duell, Tageschallenge, Einstufung, Flugreise) */
  noRetry = false;

  constructor(mode: ModeId, cards: Card[]) {
    this.mode = mode;
    this.queue = [...cards];
    this.total = cards.length;
  }

  get current(): Card | undefined { return this.queue[this.index]; }
  get isRetry(): boolean { return this.index >= this.total; }
  get done(): boolean { return this.index >= this.queue.length; }
  get position(): { n: number; of: number } { return { n: Math.min(this.index + 1, this.queue.length), of: this.queue.length }; }

  record(verdict: Verdict, answer: string, xp: number, extra: Partial<Attempt> = {}): Attempt {
    const card = this.current!;
    const a: Attempt = { card, verdict, answer, xp, retry: this.isRetry, ...extra };
    this.attempts.push(a);
    if (verdict === 'wrong' && !this.noRetry && !this.retried.has(card.id) && !this.isRetry) {
      this.retried.add(card.id);
      this.queue.push(card);
    }
    return a;
  }

  next(): void { this.index++; }

  /** Karte nachschieben (Einstufungstest: nächste Frage hängt von der Antwort ab) */
  push(c: Card): void { this.queue.push(c); this.total++; }

  /** Ergebnis der Erstversuche. */
  summary(): { total: number; right: number; almost: number; wrong: Attempt[]; xp: number } {
    const first = this.attempts.filter(a => !a.retry);
    return {
      total: first.length,
      right: first.filter(a => a.verdict === 'correct').length,
      almost: first.filter(a => a.verdict === 'almost').length,
      wrong: first.filter(a => a.verdict === 'wrong'),
      xp: this.attempts.reduce((s, a) => s + a.xp, 0),
    };
  }
}

/** Punkte für „Wo liegt …?“ nach Entfernung (0 km = 100). */
export function distancePoints(km: number, kmZero: number): number {
  if (km <= 0) return 100;
  return Math.max(0, Math.round(100 * (1 - Math.pow(km / kmZero, 0.7))));
}

export function distanceVerdict(km: number, kmZero: number): Verdict {
  if (km <= 0) return 'correct';
  if (km <= Math.min(250, kmZero * 0.12)) return 'almost';
  return 'wrong';
}

/** Temperatur-Stufe für Heiß & Kalt. */
export function temperature(km: number): { label: string; cls: string } {
  if (km <= 0) return { label: 'Gefunden!', cls: 't-found' };
  if (km < 300) return { label: 'Glühend heiß', cls: 't-5' };
  if (km < 800) return { label: 'Heiß', cls: 't-4' };
  if (km < 1800) return { label: 'Warm', cls: 't-3' };
  if (km < 3500) return { label: 'Lauwarm', cls: 't-2' };
  if (km < 6000) return { label: 'Kalt', cls: 't-1' };
  return { label: 'Eiskalt', cls: 't-0' };
}
