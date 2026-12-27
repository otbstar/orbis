// Karten aus Paketen erzeugen, filtern, auswählen; Ablenker für Multiple Choice.
import type { Card, CardState, Direction, Pack, PackItem, RegionId } from './types';
import { isDue } from './leitner';
import { nom, verb, von, zu } from './grammar';
import { levenshtein, normalize } from './answer';

export const DIR_LABEL: Record<Direction, string> = {
  c2k: 'Land → Hauptstadt',
  k2c: 'Hauptstadt → Land',
  loc: 'Land zeigen',
  name: 'Land erkennen',
  f2c: 'Flagge → Land',
  c2f: 'Land → Flagge',
};

export function cardsOf(pack: Pack): Card[] {
  const out: Card[] = [];
  for (const item of pack.items) {
    const dirs: Direction[] = item.capitals.length ? ['c2k', 'k2c', 'loc', 'name'] : ['loc', 'name'];
    if (item.iso2) dirs.push('f2c', 'c2f');
    for (const dir of dirs) {
      // Hauptstadt-Richtungen sind bei Sonderfällen und Mehrfach-Hauptstädten etwas schwerer.
      const bump = (dir === 'c2k' || dir === 'k2c') && (item.capitals.length > 1 || item.hints) ? 0.5 : 0;
      out.push({ id: `${pack.id}:${item.id}:${dir}`, packId: pack.id, item, dir, difficulty: Math.min(5, item.difficulty + bump) });
    }
  }
  return out;
}

export interface Filter {
  dirs: Direction[];
  regions: RegionId[];        // leer oder ['welt'] = alle
  maxDifficulty: number;
  minDifficulty?: number;
  includeSpecial: boolean;
}

export function matches(c: Card, f: Filter): boolean {
  if (!f.dirs.includes(c.dir)) return false;
  if (Math.floor(c.difficulty) > f.maxDifficulty) return false;
  if (f.minDifficulty && c.item.difficulty < f.minDifficulty) return false;
  if (!f.includeSpecial && c.item.status !== 'un') return false;
  if (f.regions.length && !f.regions.includes('welt') && !c.item.regions.some(r => f.regions.includes(r))) return false;
  return true;
}

export type Source = 'faellig' | 'gemischt' | 'neu' | 'zufall';

/** Wählt bis zu n Karten: fällige zuerst, dann neue, dann schwache (Kasten niedrig). */
export function pickCards(all: Card[], f: Filter, progress: Record<string, CardState>, n: number, source: Source, rnd = Math.random, now = Date.now()): Card[] {
  const pool = all.filter(c => matches(c, f));
  const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const due = shuffle(pool.filter(c => isDue(progress[c.id], now)));
  const fresh = shuffle(pool.filter(c => !progress[c.id] || progress[c.id].box === 0))
    .sort((a, b) => a.difficulty - b.difficulty); // neue Karten: leichte zuerst
  const rest = shuffle(pool.filter(c => progress[c.id] && progress[c.id].box > 0 && !isDue(progress[c.id], now)))
    .sort((a, b) => progress[a.id].box - progress[b.id].box);
  let ordered: Card[];
  if (source === 'faellig') ordered = due;
  else if (source === 'neu') ordered = fresh;
  else if (source === 'zufall') ordered = shuffle([...pool]);
  else ordered = [...due, ...fresh.slice(0, Math.max(3, Math.ceil(n / 2))), ...rest, ...fresh.slice(Math.max(3, Math.ceil(n / 2)))];
  // gleiche Länder nicht direkt hintereinander in verschiedenen Richtungen
  const seen = new Set<string>();
  const first: Card[] = [], later: Card[] = [];
  for (const c of ordered) (seen.has(c.item.id) ? later : first).push(c), seen.add(c.item.id);
  return shuffle([...first, ...later].slice(0, n));
}

export function dueCount(all: Card[], f: Filter, progress: Record<string, CardState>, now = Date.now()): number {
  return all.filter(c => matches(c, f) && isDue(progress[c.id], now)).length;
}

/** Richtige Antworten (Anzeige zuerst) für eine Karte in Texteingabe. */
export function acceptedAnswers(c: Card): string[] {
  if (c.dir === 'c2k') return c.item.capitals.flatMap(k => [k.name.de, k.name.en, ...k.alt]);
  return [c.item.name.de, c.item.name.en, ...c.item.alt];
}

export function primaryAnswer(c: Card): string {
  if (c.dir === 'c2k') return c.item.capitals.map(k => k.name.de).join(' / ');
  return c.item.name.de;
}

/** „Wo liegt die Schweiz?“, „Wo liegen die Niederlande?“ */
export function where(i: PackItem): string { return `Wo ${verb(i, 'liegt')} ${nom(i)}?`; }

export function questionText(c: Card): string {
  switch (c.dir) {
    case 'c2k': return c.item.capitals.length > 1 ? `Nenne eine Hauptstadt ${von(c.item)}.` : `Wie heißt die Hauptstadt ${von(c.item)}?`;
    case 'k2c': return `Zu welchem Land gehört die Hauptstadt ${c.item.capitals.map(k => k.name.de).join(' / ')}?`;
    case 'loc': return where(c.item);
    case 'name': return 'Welches Land ist markiert?';
    case 'f2c': return 'Zu welchem Land gehört diese Flagge?';
    case 'c2f': return `Welche Flagge gehört ${zu(c.item)}?`;
  }
}

/**
 * Ablenker: Nachbarn, gleiche Region und ähnliche Namen – je nach Stufe nur aus erlaubter Schwierigkeit.
 * Liefert Pack-Items (ohne das richtige).
 */
export function distractors(target: PackItem, items: PackItem[], neighbors: Map<string, string[]>, n: number, maxDifficulty: number, rnd = Math.random): PackItem[] {
  const pool = items.filter(i => i.id !== target.id && i.difficulty <= Math.max(maxDifficulty, target.difficulty) + 1 && (target.capitals.length === 0 || i.capitals.length > 0));
  const byId = new Map(pool.map(i => [i.id, i]));
  const score = new Map<string, number>();
  const add = (id: string, s: number) => byId.has(id) && score.set(id, (score.get(id) ?? 0) + s);
  for (const nb of neighbors.get(target.geoId) ?? []) {
    const it = items.find(i => i.geoId === nb);
    if (it) add(it.id, 3);
  }
  const tn = normalize(target.name.de);
  for (const i of pool) {
    if (i.regions.some(r => target.regions.includes(r))) add(i.id, 2);
    const d = levenshtein(tn, normalize(i.name.de));
    if (d <= 3) add(i.id, 2);
    if (normalize(i.name.de)[0] === tn[0]) add(i.id, 0.5);
    add(i.id, rnd() * 2.5); // Zufall, damit es nicht immer dieselben sind
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => byId.get(id)!);
}
