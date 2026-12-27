// Weltreise (0.3): Etappen, Stationen, Reisepass, Reisetage und Wochenziel – ohne Oberfläche.
// Leitgedanken: ein klarer nächster Schritt, aber nichts gesperrt (Selbstbestimmung); Fortschritt geht nie
// verloren (keine „gerissene Serie“); das Wochenziel legt jeder selbst fest.
import type { PackItem, Profile } from './types';
import { stufe } from './stufen';

export type StationKind = 'entdecken' | 'puzzle' | 'pruefen' | 'reise' | 'finale';

export interface Chapter {
  id: string;
  name: string;
  intro: string;
  /** Länder, bekannte zuerst – je Stufe wird vorne abgeschnitten */
  ids: string[];
  view: [number, number, number];
  third: 'pruefen' | 'reise';
}

export const CHAPTERS: Chapter[] = [
  { id: 'nachbarn', name: 'Rund um Deutschland', intro: 'Wir starten gleich vor der Haustür. Wer wohnt eigentlich nebenan?', ids: ['DEU', 'FRA', 'POL', 'AUT', 'CHE', 'NLD', 'DNK', 'BEL', 'CZE', 'LUX'], view: [9.5, 50.6, 5], third: 'reise' },
  { id: 'norden', name: 'Hoher Norden', intro: 'Zieh dich warm an! Hier scheint im Sommer manchmal die ganze Nacht die Sonne.', ids: ['NOR', 'SWE', 'FIN', 'ISL', 'DNK', 'EST', 'LVA', 'LTU'], view: [12, 62.5, 3.2], third: 'pruefen' },
  { id: 'atlantik', name: 'Am Atlantik', intro: 'Riechst du das Salz in der Luft? Wir folgen der Küste.', ids: ['GBR', 'FRA', 'ESP', 'PRT', 'IRL', 'NLD', 'BEL', 'ISL'], view: [-3, 50, 3.2], third: 'pruefen' },
  { id: 'mittelmeer', name: 'Rund ums Mittelmeer', intro: 'Ein Meer, drei Erdteile. Wir reisen einmal außen herum.', ids: ['ITA', 'GRC', 'ESP', 'TUR', 'EGY', 'HRV', 'MAR', 'TUN', 'DZA', 'LBY', 'CYP', 'ALB'], view: [16, 37.5, 2.9], third: 'reise' },
  { id: 'donau', name: 'Donau und Balkan', intro: 'Viele Länder auf kleinem Raum. Hier wird das Puzzle spannend!', ids: ['HUN', 'ROU', 'BGR', 'SRB', 'HRV', 'SVK', 'SVN', 'UKR', 'BIH', 'MKD', 'ALB', 'MNE'], view: [21.5, 45.5, 5], third: 'reise' },
  { id: 'nil', name: 'Den Nil hinauf', intro: 'Wir folgen dem Nil – vom Mittelmeer bis weit in den Süden.', ids: ['EGY', 'KEN', 'SDN', 'ETH', 'UGA', 'TZA', 'SSD', 'RWA', 'ERI', 'BDI'], view: [33, 10, 2.3], third: 'reise' },
  { id: 'suedafrika', name: 'Afrikas Süden', intro: 'Savanne, Wüste und eine riesige Insel. Los geht’s!', ids: ['ZAF', 'MDG', 'NAM', 'BWA', 'ZMB', 'ZWE', 'MOZ', 'AGO', 'COD', 'MWI', 'LSO', 'SWZ'], view: [27, -18, 2.2], third: 'reise' },
  { id: 'arabien', name: 'Arabien und Persien', intro: 'Heiße Wüsten, uralte Städte – und viele Geschichten.', ids: ['SAU', 'IRN', 'ARE', 'IRQ', 'ISR', 'JOR', 'SYR', 'LBN', 'YEM', 'OMN', 'QAT', 'KWT'], view: [46, 27.5, 3.1], third: 'reise' },
  { id: 'himalaya', name: 'Rund um den Himalaya', intro: 'Jetzt geht es hoch hinaus: zu den höchsten Bergen der Erde.', ids: ['IND', 'CHN', 'PAK', 'NPL', 'BGD', 'LKA', 'MMR', 'BTN', 'AFG'], view: [86, 28, 2.1], third: 'pruefen' },
  { id: 'suedostasien', name: 'Südostasien', intro: 'Tausende Inseln und dichter Regenwald.', ids: ['THA', 'VNM', 'IDN', 'PHL', 'MYS', 'KHM', 'LAO', 'SGP', 'MMR', 'BRN', 'TLS'], view: [112, 6, 2.3], third: 'pruefen' },
  { id: 'fernost', name: 'Ferner Osten', intro: 'Weit im Osten geht für viele die Sonne auf.', ids: ['JPN', 'CHN', 'KOR', 'PRK', 'MNG', 'VNM'], view: [116, 36, 2.1], third: 'pruefen' },
  { id: 'suedsee', name: 'Australien und Südsee', intro: 'Ganz viel Meer und winzige Inseln. Augen auf!', ids: ['AUS', 'NZL', 'PNG', 'IDN', 'FJI', 'SLB', 'VUT', 'WSM', 'TON'], view: [152, -20, 1.8], third: 'pruefen' },
  { id: 'suedamerika', name: 'Südamerika', intro: 'Vom Regenwald bis fast ans Eis im Süden.', ids: ['BRA', 'ARG', 'CHL', 'PER', 'COL', 'VEN', 'ECU', 'BOL', 'PRY', 'URY', 'GUY', 'SUR'], view: [-61, -20, 1.8], third: 'reise' },
  { id: 'nordamerika', name: 'Von Kanada bis Panama', intro: 'Ein langer Weg von Norden nach Süden. Bereit?', ids: ['USA', 'CAN', 'MEX', 'CUB', 'PAN', 'GTM', 'CRI', 'NIC', 'HND', 'JAM', 'DOM', 'HTI'], view: [-94, 32, 1.6], third: 'pruefen' },
  { id: 'westafrika', name: 'Westafrika', intro: 'Viele Nachbarn dicht an dicht. Findest du den Weg?', ids: ['NGA', 'GHA', 'SEN', 'CIV', 'MLI', 'BFA', 'NER', 'GIN', 'LBR', 'SLE', 'TGO', 'BEN'], view: [-2, 12.5, 3.1], third: 'reise' },
  { id: 'seidenstrasse', name: 'Auf der Seidenstraße', intro: 'Auf alten Handelswegen quer durch Asien.', ids: ['KAZ', 'MNG', 'UZB', 'AFG', 'TKM', 'KGZ', 'TJK', 'CHN'], view: [73, 43, 2.3], third: 'reise' },
];

export const STATION_NAME: Record<StationKind, string> = {
  entdecken: 'Umschauen', puzzle: 'Puzzle', pruefen: 'Stimmt das?', reise: 'Länderreise', finale: 'Finale',
};

export function chapterById(id: string): Chapter | undefined { return CHAPTERS.find(c => c.id === id); }
export function stationsOf(c: Chapter): StationKind[] { return ['entdecken', 'puzzle', c.third, 'finale']; }
export function stationKey(c: Chapter, k: StationKind): string { return `${c.id}:${k}`; }

/** Länder der Etappe passend zur Stufe (6 / 8 / 10 / alle) */
export function chapterIds(c: Chapter, p: Pick<Profile, 'stufe'>): string[] {
  const n = [6, 6, 8, 10, 12][stufe(p.stufe).maxDifficulty - 1] ?? 8;
  return c.ids.slice(0, n);
}

export function chapterDone(p: Profile, c: Chapter): number {
  return stationsOf(c).filter(k => p.journey[stationKey(c, k)]).length;
}

/** Vorschlag für den nächsten Schritt: zuletzt begonnene Etappe, sonst die erste offene. */
export function nextStep(p: Profile): { chapter: Chapter; station: StationKind } | null {
  const started = CHAPTERS.filter(c => { const n = chapterDone(p, c); return n > 0 && n < 4; })
    .sort((a, b) => last(p, b) - last(p, a));
  const c = started[0] ?? CHAPTERS.find(x => chapterDone(p, x) === 0);
  if (!c) return null;
  return { chapter: c, station: stationsOf(c).find(k => !p.journey[stationKey(c, k)])! };
}
function last(p: Profile, c: Chapter): number { return Math.max(0, ...stationsOf(c).map(k => p.journey[stationKey(c, k)] ?? 0)); }

/** Station abschließen. @returns true, wenn damit die ganze Etappe erstmals fertig ist */
export function completeStation(p: Profile, c: Chapter, k: StationKind, now = Date.now()): boolean {
  const key = stationKey(c, k);
  const first = !p.journey[key];
  p.journey[key] = p.journey[key] ?? now;
  return first && chapterDone(p, c) === 4;
}

// ---------- Reisepass ----------

/** Stempel eintragen; true = neu */
export function stamp(p: Profile, id: string, now = Date.now()): boolean {
  if (p.passport[id]) return false;
  p.passport[id] = now;
  return true;
}

export interface Outfit { id: string; name: string; need: number }
/** Kleidung für den Begleiter – wird mit Stempeln freigeschaltet, nie gekauft, nie zufällig */
export const OUTFITS: Outfit[] = [
  { id: 'schal', name: 'Reiseschal', need: 5 },
  { id: 'hut', name: 'Forscherhut', need: 15 },
  { id: 'brille', name: 'Fliegerbrille', need: 30 },
  { id: 'kompass', name: 'Kompass', need: 60 },
  { id: 'krone', name: 'Weltkrone', need: 120 },
];
export function stampCount(p: Profile, items: PackItem[]): number {
  return items.filter(i => i.status === 'un' && p.passport[i.id]).length;
}

// ---------- Reisetage ----------

export function markDay(p: Profile, day: string): boolean {
  if (p.days.includes(day)) return false;
  p.days.push(day);
  p.days.sort();
  if (p.days.length > 4000) p.days.splice(0, p.days.length - 4000);
  return true;
}

function key(d: Date): string { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/** Diese Woche (Montag bis Sonntag) */
export function week(p: Pick<Profile, 'days' | 'weekGoal'>, now = new Date()): { days: { key: string; done: boolean; today: boolean }[]; count: number; goal: number; reached: boolean } {
  const set = new Set(p.days);
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 12);
  const days = Array.from({ length: 7 }, (_, i) => {
    const k = key(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i, 12));
    return { key: k, done: set.has(k), today: k === key(now) };
  });
  const count = days.filter(d => d.done).length;
  return { days, count, goal: p.weekGoal, reached: count >= p.weekGoal };
}

/** Tage seit dem letzten Reisetag (null = noch nie gespielt) */
export function daysAway(p: Pick<Profile, 'days'>, now = new Date()): number | null {
  const l = p.days[p.days.length - 1];
  if (!l) return null;
  return Math.max(0, Math.round((new Date(key(now) + 'T12:00:00').getTime() - new Date(l + 'T12:00:00').getTime()) / 86_400_000));
}
