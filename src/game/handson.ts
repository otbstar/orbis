// Logik der Mitmach-Spiele (0.3): Länderreise, Stimmt das?, Schatzsuche, Weltlabor – ohne Oberfläche.
import type { PackItem } from './types';
import { Nom, acc, inn, isPlural, nom, verb, von, zu } from './grammar';

export interface World {
  items: PackItem[];
  neighbors: (geoId: string) => string[];
  byGeo: (geoId: string) => PackItem | undefined;
  area: (geoId: string) => number;
  coast: (geoId: string) => boolean;
  /** Breitengrad-Spannen der einzelnen Landflächen */
  latSpans: (geoId: string) => [number, number][];
}

type Rnd = () => number;
const pickOne = <T,>(a: T[], rnd: Rnd): T => a[Math.floor(rnd() * a.length)];
export function shuffled<T>(a: T[], rnd: Rnd = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

// ---------- Länderreise ----------

/** Grenzen, die nur über weit entfernte Landesteile bestehen (Französisch-Guayana) */
const FAR = new Set(['FRA|BRA', 'BRA|FRA', 'FRA|SUR', 'SUR|FRA']);
export function landNeighbors(w: World, id: string): string[] {
  return w.neighbors(id).filter(n => w.byGeo(n) && !FAR.has(`${id}|${n}`));
}
export function isFarBorder(a: string, b: string): boolean { return FAR.has(`${a}|${b}`); }

export function shortestPath(w: World, from: string, to: string): string[] | null {
  const prev = new Map<string, string | null>([[from, null]]);
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    if (c === to) { const out: string[] = []; for (let x: string | null = c; x; x = prev.get(x) ?? null) out.unshift(x); return out; }
    for (const n of landNeighbors(w, c)) if (!prev.has(n)) { prev.set(n, c); q.push(n); }
  }
  return null;
}

/** Start und Ziel: `min`..`max` Grenzen auseinander, möglichst aus der Vorgabe */
export function makeTrip(w: World, pool: string[], min: number, max: number, rnd: Rnd = Math.random): { from: string; to: string; best: string[] } | null {
  const cands: { from: string; to: string; best: string[] }[] = [];
  for (const a of pool) for (const b of pool) {
    if (a === b) continue;
    const p = shortestPath(w, a, b);
    if (p && p.length >= 3) cands.push({ from: a, to: b, best: p });
  }
  if (!cands.length) return null;
  const fit = cands.filter(c => c.best.length - 1 >= min && c.best.length - 1 <= max);
  if (fit.length) return pickOne(fit, rnd);
  const longest = Math.max(...cands.map(c => c.best.length));
  return pickOne(cands.filter(c => c.best.length === (longest - 1 < min ? longest : Math.min(...cands.map(x => x.best.length)))), rnd);
}

// ---------- Stimmt das? (der Begleiter behauptet etwas, das Kind prüft und verbessert) ----------

export type ClaimKind = 'hauptstadt' | 'flagge' | 'nachbarn' | 'groesse' | 'meer';
export interface Claim {
  kind: ClaimKind;
  item: PackItem;
  other?: PackItem;
  text: string;
  truth: boolean;
  /** richtige Aussage für die Auflösung */
  explain: string;
  /** Auswahl zum Verbessern (nur bei falscher Behauptung) */
  fix?: { options: string[]; right: string; ask: string };
  /** Karte, deren Lernstand sich ändert */
  dir?: 'c2k' | 'f2c';
}

/** Beliebte Verwechslungen – große Stadt statt Hauptstadt */
export const MIXUPS: Record<string, string> = {
  AUS: 'Sydney', TUR: 'Istanbul', BRA: 'Rio de Janeiro', CAN: 'Toronto', CHE: 'Zürich', USA: 'New York', NZL: 'Auckland', MAR: 'Casablanca',
  NGA: 'Lagos', VNM: 'Ho-Chi-Minh-Stadt', IND: 'Mumbai', KAZ: 'Almaty', PAK: 'Karatschi', ARE: 'Dubai', ECU: 'Guayaquil', CHN: 'Shanghai',
  ITA: 'Mailand', ESP: 'Barcelona', EGY: 'Alexandria', ZWE: 'Bulawayo', CMR: 'Duala', SYR: 'Aleppo', SAU: 'Mekka', POL: 'Krakau', PRT: 'Porto',
};

const cap = (i: PackItem) => i.capitals.map(c => c.name.de).join(' / ');
const ratioText = (r: number) => r >= 10 ? `rund ${Math.round(r)}-mal` : `etwa ${r.toLocaleString('de-DE', { maximumFractionDigits: 1 })}-mal`;

export function makeClaim(w: World, item: PackItem, kind: ClaimKind, truth: boolean, rnd: Rnd = Math.random): Claim | null {
  const same = w.items.filter(i => i.id !== item.id && i.status === 'un' && i.capitals.length && i.regions.some(r => item.regions.includes(r)) && i.difficulty <= Math.max(3, item.difficulty + 1));
  const n = item.name.de;
  if (kind === 'hauptstadt') {
    if (item.capitals.length !== 1 || item.note) return null;
    const right = cap(item);
    const pool = shuffled(same.filter(i => cap(i) !== right && i.capitals.length === 1), rnd).map(cap);
    if (pool.length < 3) return null;
    const wrong = MIXUPS[item.id] ?? pool[0];
    const options = shuffled([right, ...pool.filter(c => c !== wrong).slice(0, 2)], rnd); // die verworfene Behauptung steht nicht mehr zur Wahl
    return { kind, item, truth, dir: 'c2k', text: `Die Hauptstadt ${von(item)} heißt ${truth ? right : wrong}.`,
      explain: `Die Hauptstadt ${von(item)} ist ${right}.${!truth && MIXUPS[item.id] ? ` ${wrong} ist zwar sehr bekannt, aber nicht die Hauptstadt.` : ''}`,
      fix: truth ? undefined : { options, right, ask: `Wie heißt die Hauptstadt ${von(item)} wirklich?` } };
  }
  if (kind === 'flagge') {
    if (!item.iso2) return null;
    const pool = shuffled(same.filter(i => i.iso2), rnd);
    if (pool.length < 3) return null;
    const claimed = truth ? item : pool[0];
    return { kind, item, other: claimed, truth, dir: 'f2c', text: `Diese Flagge gehört ${zu(claimed)}.`, explain: `Das ist die Flagge ${von(item)}.`,
      fix: truth ? undefined : { options: shuffled([n, pool[1].name.de, pool[2].name.de], rnd), right: n, ask: 'Zu welchem Land gehört die Flagge wirklich?' } };
  }
  if (kind === 'nachbarn') {
    const nb = landNeighbors(w, item.geoId).map(g => w.byGeo(g)!).filter(i => i.status === 'un');
    const set = new Set(w.neighbors(item.geoId));
    const sure = nb.filter(i => !SPECIAL_BORDER.has(`${item.id}|${i.id}`) && !SPECIAL_BORDER.has(`${i.id}|${item.id}`));
    const other = truth ? (sure.length ? pickOne(sure, rnd) : null) : (() => { const c = same.filter(i => !set.has(i.geoId) && !SPECIAL_BORDER.has(`${item.id}|${i.id}`) && !SPECIAL_BORDER.has(`${i.id}|${item.id}`)); return c.length ? pickOne(c, rnd) : null; })();
    if (!other) return null;
    return { kind, item, other, truth, text: `${Nom(item)} und ${nom(other)} haben eine gemeinsame Landgrenze.`,
      explain: truth ? `Ja, ${nom(item)} und ${nom(other)} liegen direkt nebeneinander.` : nb.length ? `${Nom(item)} ${verb(item, 'grenzt')} an ${nb.slice(0, 4).map(acc).join(', ')}${nb.length > 4 ? ' und weitere' : ''} – nicht an ${acc(other)}.` : `${Nom(item)} ${verb(item, 'hat')} gar keine Landgrenze.` };
  }
  if (kind === 'groesse') {
    const a = w.area(item.geoId);
    const c = same.filter(i => { const r = w.area(i.geoId) / a; return r > 1.4 || r < 1 / 1.4; });
    if (!c.length) return null;
    const other = pickOne(c, rnd), b = w.area(other.geoId);
    const [big, small] = a > b ? [item, other] : [other, item];
    const [x, y] = truth ? [big, small] : [small, big];
    return { kind, item, other, truth, text: `${Nom(x)} ${verb(x, 'ist')} größer als ${nom(y)}.`, explain: `${Nom(big)} ${verb(big, 'ist')} ${ratioText(Math.max(a, b) / Math.min(a, b))} so groß wie ${nom(small)}.` };
  }
  const coast = w.coast(item.geoId);
  // „Kaspisches Meer“ und „Totes Meer“ sind Seen – das wäre eine Fangfrage
  if ((item.note && item.status !== 'un') || ['KAZ', 'AZE', 'TKM', 'UZB'].includes(item.id)) return null;
  const says = truth ? coast : !coast;
  return { kind: 'meer', item, truth, text: says ? `${Nom(item)} ${verb(item, 'liegt')} am Meer.` : `${Nom(item)} ${verb(item, 'hat')} keine Küste am Meer.`, explain: coast ? `${Nom(item)} ${verb(item, 'hat')} eine Meeresküste.` : `${Nom(item)} ${verb(item, 'liegt')} im Binnenland – ganz ohne Meeresküste.` };
}

/** Grenzen außerhalb des Mutterlands (Hans-Insel, Ceuta/Melilla, Golan, Gibraltar, Zypern-Basen, St. Martin) – nie als „falsch“ abfragen */
const SPECIAL_BORDER = new Set(['DNK|CAN', 'ESP|MAR', 'GBR|ESP', 'GBR|CYP', 'FRA|NLD', 'FRA|BRA', 'FRA|SUR', 'ISR|SYR']);

/** Eine Runde: jedes Land höchstens einmal, gemischte Arten, etwa die Hälfte falsch */
export function makeClaims(w: World, pool: PackItem[], n: number, rnd: Rnd = Math.random): Claim[] {
  const kinds: ClaimKind[] = ['hauptstadt', 'nachbarn', 'flagge', 'groesse', 'meer'];
  const out: Claim[] = [];
  const truths = shuffled(Array.from({ length: n }, (_, i) => i % 2 === 0), rnd);
  let order: PackItem[] = [];
  for (let guard = 0; out.length < n && guard < n * 20; guard++) {
    if (!order.length) order = shuffled(pool, rnd);
    const it = order.pop()!;
    const c = makeClaim(w, it, kinds[(out.length + guard) % kinds.length], truths[out.length], rnd);
    if (c && !out.some(o => o.text === c.text || (o.item === c.item && o.kind === c.kind))) out.push(c);
  }
  return out;
}

// ---------- Schatzsuche (offene Aufträge mit vielen richtigen Lösungen) ----------

export interface Quest { id: string; text: string; ok: (i: PackItem) => boolean; why: (i: PackItem) => string }

function crosses(w: World, id: string, lat: number): boolean { return w.latSpans(id).some(([a, b]) => a < lat && b > lat); }
const nbCount = (w: World, i: PackItem) => w.neighbors(i.geoId).filter(g => w.byGeo(g)).length;

export function quests(w: World, rnd: Rnd = Math.random): Quest[] {
  const de = w.area('DEU');
  const plural = (k: number) => `${k} ${k === 1 ? 'Nachbarland' : 'Nachbarländer'}`;
  const N = Nom, V = verb;
  const DEU = w.byGeo('DEU')!;
  const size = (i: PackItem) => { const r = w.area(i.geoId) / de; return i.id === 'DEU' ? 'Das ist Deutschland selbst.' : r >= 1 ? `${N(i)} ${V(i, 'ist')} ${ratioText(r)} so groß wie Deutschland.` : `${N(DEU)} ist ${ratioText(1 / r)} so groß wie ${nom(i)}.`; };
  const coast = (i: PackItem) => w.coast(i.geoId) ? `${N(i)} ${V(i, 'liegt')} am Meer.` : `${N(i)} ${V(i, 'hat')} keine Meeresküste.`;
  const count = (i: PackItem) => i.id === 'DNK' ? 'Dänemark grenzt nur an Deutschland – nur Grönland hat auf einer winzigen Insel noch eine Grenze zu Kanada.'
    : i.id === 'CAN' ? 'Kanada grenzt an die Vereinigten Staaten – und auf einer winzigen Insel an Grönland.'
    : i.id === 'CYP' ? 'Zypern ist eine Insel. Eine Grenzlinie teilt sie aber in zwei Teile.'
    : `${N(i)} ${V(i, 'hat')} ${nbCount(w, i) ? plural(nbCount(w, i)) : 'keine einzige Landgrenze'}.`;
  const anchor = pickOne(['DEU', 'BRA', 'CHN', 'RUS', 'FRA', 'TUR', 'COD', 'IND', 'SDN', 'POL'].map(w.byGeo).filter((x): x is PackItem => !!x), rnd);
  const letter = pickOne(['B', 'K', 'M', 'P', 'S', 'T'], rnd);
  const capL = pickOne(['B', 'M', 'P', 'S', 'L', 'A'], rnd);
  const sea = ['KIR', 'MDV'];                                               // Äquator läuft zwischen den Inseln durchs Meer
  const eq = (i: PackItem) => i.id === 'STP' || sea.includes(i.id) || crosses(w, i.geoId, 0); // São Tomé: Äquator läuft über die kleine Insel Rolas
  const pol = (i: PackItem) => i.id === 'ISL' || crosses(w, i.geoId, 66.56); // Island: Polarkreis läuft über die Insel Grímsey
  const next = (i: PackItem) => w.neighbors(anchor.geoId).includes(i.geoId);
  const all: Quest[] = [
    { id: 'binnen', text: 'Finde ein Land, das nirgends ans Meer grenzt.', ok: i => !w.coast(i.geoId), why: coast },
    { id: 'insel', text: 'Finde ein Land ganz ohne Landgrenze – rundherum nur Wasser.', ok: i => nbCount(w, i) === 0, why: count },
    { id: 'viele', text: 'Finde ein Land mit mindestens 7 Nachbarländern.', ok: i => nbCount(w, i) >= 7, why: count },
    { id: 'einer', text: 'Finde ein Land, das genau ein Nachbarland hat.', ok: i => nbCount(w, i) === 1, why: count },
    { id: 'aequator', text: 'Finde ein Land, durch das der Äquator läuft.', ok: eq, why: i => sea.includes(i.id) ? `Der Äquator läuft zwischen den Inseln ${von(i)} durchs Meer.` : eq(i) ? `Der Äquator läuft durch ${acc(i)}.` : `${N(i)} ${V(i, 'liegt')} nicht auf dem Äquator.` },
    { id: 'polarkreis', text: 'Finde ein Land, das bis über den nördlichen Polarkreis reicht.', ok: pol, why: i => pol(i) ? `${N(i)} ${V(i, 'reicht')} bis über den Polarkreis.` : `${N(i)} ${V(i, 'reicht')} nicht bis zum nördlichen Polarkreis.` },
    { id: 'riese', text: 'Finde ein Land, das mindestens 5-mal so groß ist wie Deutschland.', ok: i => w.area(i.geoId) >= 5 * de, why: size },
    { id: 'zwerg', text: 'Finde ein Land, das höchstens halb so groß ist wie Deutschland.', ok: i => w.area(i.geoId) <= de / 2, why: size },
    { id: 'nachbar', text: `Finde ein Nachbarland ${von(anchor)}.`, ok: next, why: i => i.id === anchor.id ? `Das ${isPlural(i) ? 'sind' : 'ist'} ${nom(anchor)} selbst – gesucht ist ein Nachbar.` : isFarBorder(i.geoId, anchor.geoId) ? 'Stimmt – aber nur über Französisch-Guayana, das zu Frankreich gehört und in Südamerika liegt.' : `${N(i)} ${V(i, 'grenzt')} ${next(i) ? '' : 'nicht '}an ${acc(anchor)}.` },
    { id: 'name', text: `Finde ein Land, dessen Name mit ${letter} beginnt.`, ok: i => i.name.de[0] === letter, why: i => `Das ${isPlural(i) ? 'sind' : 'ist'} ${nom(i)}.` },
    { id: 'hauptstadt', text: `Finde ein Land, dessen Hauptstadt mit ${capL} beginnt.`, ok: i => i.capitals.some(c => c.name.de[0] === capL), why: i => i.capitals.length > 1 ? `Die Hauptstädte ${von(i)} sind ${i.capitals.map(c => c.name.de).join(' und ')}.` : i.capitals.length ? `Die Hauptstadt ${von(i)} ist ${cap(i)}.` : `${N(i)} ${V(i, 'hat')} keine offizielle Hauptstadt.` },
    { id: 'menschen', text: 'Finde ein Land, in dem mehr als 150 Millionen Menschen leben.', ok: i => (i.facts.population ?? 0) > 150e6, why: i => { const p = i.facts.population ?? 0; const I = inn(i); return `${I[0].toUpperCase() + I.slice(1)} leben ungefähr ${p < 1e6 ? (Math.round(p / 1000) * 1000).toLocaleString('de-DE') : (p / 1e6).toLocaleString('de-DE', { maximumFractionDigits: p < 1e7 ? 1 : 0 }) + ' Millionen'} Menschen.`; } },
  ];
  return shuffled(all, rnd);
}

// ---------- Weltlabor ----------

export function antipode(lon: number, lat: number): [number, number] { return [lon > 0 ? lon - 180 : lon + 180, -lat]; }

const R = Math.PI / 180;
/** Sonnenhöhe in Grad an einem Ort, wenn die Sonne über `sun` senkrecht steht */
export function sunAltitude(lon: number, lat: number, sun: { lon: number; lat: number }): number {
  return Math.asin(Math.sin(lat * R) * Math.sin(sun.lat * R) + Math.cos(lat * R) * Math.cos(sun.lat * R) * Math.cos((lon - sun.lon) * R)) / R;
}
const dLon = (a: number, b: number) => ((a - b + 540) % 360) - 180;

export interface SunGoal { id: string; text: string; tip: string; explain: string; at: [number, number]; ok: (s: { lon: number; lat: number }) => boolean }
export const SUN_GOALS: SunGoal[] = [
  { id: 'mittag', at: [139.69, 35.69], text: 'In Tokio soll gerade Mittag sein.', tip: 'Schieb die Uhrzeit, bis die Sonne über Japan steht.', explain: 'Mittag ist dort, wo die Sonne am höchsten steht. Bei uns in Deutschland ist es dann noch mitten in der Nacht!', ok: s => Math.abs(dLon(s.lon, 139.69)) < 9 },
  { id: 'aufgang', at: [-74, 40.71], text: 'In New York soll gerade die Sonne aufgehen.', tip: 'Die Grenze zwischen Tag und Nacht muss über New York liegen – und die Sonne steht östlich davon.', explain: 'Die Erde dreht sich nach Osten. Darum taucht die Sonne immer zuerst im Osten auf.', ok: s => Math.abs(sunAltitude(-74, 40.71, s)) < 6 && dLon(s.lon, -74) > 0 },
  { id: 'nordpol', at: [0, 89.5], text: 'Am Nordpol soll die Sonne den ganzen Tag scheinen.', tip: 'Dreh nicht an der Uhrzeit, sondern am Datum.', explain: 'Im Sommer ist die Nordhalbkugel zur Sonne geneigt. Am Nordpol geht sie dann monatelang nicht unter.', ok: s => s.lat > 6 },
  { id: 'sommer', at: [13.4, 52.52], text: 'In Berlin soll die Sonne so hoch stehen wie nur möglich.', tip: 'Du brauchst beides: das richtige Datum und die richtige Uhrzeit.', explain: 'Am 21. Juni mittags steht die Sonne bei uns am höchsten – gut 60 Grad über dem Horizont.', ok: s => sunAltitude(13.4, 52.52, s) > 58.5 },
  { id: 'gegensatz', at: [151.2, -33.87], text: 'In Sydney soll heller Tag sein und in Berlin dunkle Nacht.', tip: 'Schieb die Uhrzeit und schau, wo die Stadtlichter leuchten.', explain: 'Sydney liegt fast auf der anderen Seite der Erde. Wenn Kinder dort zur Schule gehen, schläfst du.', ok: s => sunAltitude(151.2, -33.87, s) > 20 && sunAltitude(13.4, 52.52, s) < -12 },
  { id: 'suedpol', at: [0, -89.5], text: 'Bei den Pinguinen am Südpol soll es nie dunkel werden.', tip: 'Denk an das Datum. Wann ist im Süden Sommer?', explain: 'Wenn bei uns Winter ist, hat die Antarktis Sommer – und die Sonne geht dort nicht unter.', ok: s => s.lat < -6 },
];

/** Länderwaage: Ziel und Auswahl, sodass sich das Ziel mit höchstens 8 % Abweichung treffen lässt */
export function makeScale(w: World, targets: PackItem[], pool: PackItem[], rnd: Rnd = Math.random): { target: PackItem; choices: PackItem[]; solution: PackItem[] } | null {
  for (let t = 0; t < 400; t++) {
    const target = pickOne(targets, rnd), goal = w.area(target.geoId);
    const c = shuffled(pool.filter(i => i.id !== target.id && w.area(i.geoId) < goal * 0.8 && w.area(i.geoId) > goal * 0.03), rnd).slice(0, 7);
    if (c.length < 5) continue;
    let best: PackItem[] | null = null, diff = Infinity;
    for (let m = 1; m < 1 << c.length; m++) {
      const s = c.filter((_, i) => m & (1 << i));
      if (s.length < 2 || s.length > 5) continue;
      const d = Math.abs(s.reduce((a, i) => a + w.area(i.geoId), 0) / goal - 1);
      if (d < diff) { diff = d; best = s; }
    }
    if (best && diff < 0.05) return { target, choices: c, solution: best };
  }
  return null;
}

export const COMPASS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
/** Himmelsrichtung von a nach b */
export function bearingName(a: [number, number], b: [number, number]): string {
  const y = Math.sin((b[0] - a[0]) * R) * Math.cos(b[1] * R);
  const x = Math.cos(a[1] * R) * Math.sin(b[1] * R) - Math.sin(a[1] * R) * Math.cos(b[1] * R) * Math.cos((b[0] - a[0]) * R);
  return COMPASS[Math.round(((Math.atan2(y, x) / R + 360) % 360) / 45) % 8];
}
