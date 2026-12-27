// Zusatzlogik ohne Oberfläche: Tageschallenge, Einstufungstest, Detektiv-Hinweise, Abzeichen.
import type { Card, PackItem, Profile } from './types';
import { review } from './leitner';
import { levelFromXp } from './stufen';
import { CHAPTERS, chapterDone } from './journey';

// ---------- Zufall mit Startwert (für die Tageschallenge: gleiche Fragen für alle) ----------

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 10 Fragen des Tages: gleiche für alle Profile, gemischte Richtungen, bekannte bis mittlere Länder. */
export function dailyCards(all: Card[], day: string, n = 10): Card[] {
  const rnd = seeded(hashString('orbis-' + day));
  const pool = all.filter(c => c.item.status === 'un' && c.item.difficulty <= 3 && ['c2k', 'k2c', 'name', 'f2c'].includes(c.dir));
  const out: Card[] = [];
  const used = new Set<string>();
  while (out.length < n && used.size < pool.length) {
    const c = pool[Math.floor(rnd() * pool.length)];
    if (used.has(c.item.id)) { used.add(c.id); continue; }
    used.add(c.item.id);
    out.push(c);
  }
  return out;
}

// ---------- Einstufungstest ----------

/**
 * Treppenverfahren: Start bei Schwierigkeit 2, richtig -> +1, falsch -> -1.
 * Ergebnis = Mittel der Schwierigkeit der letzten Fragen, gewichtet nach richtig/falsch.
 */
export class Placement {
  level = 2;
  readonly total: number;
  readonly answers: { d: number; ok: boolean }[] = [];
  private used = new Set<string>();
  constructor(total = 15) { this.total = total; }

  get done(): boolean { return this.answers.length >= this.total; }

  next(all: Card[], rnd = Math.random): Card | null {
    const dirs = this.answers.length % 3 === 2 ? ['loc'] : ['c2k', 'name'];
    let pool = all.filter(c => c.item.status === 'un' && c.item.difficulty === this.level && dirs.includes(c.dir) && !this.used.has(c.item.id));
    if (!pool.length) pool = all.filter(c => c.item.status === 'un' && Math.abs(c.item.difficulty - this.level) <= 1 && !this.used.has(c.item.id));
    if (!pool.length) return null;
    const c = pool[Math.floor(rnd() * pool.length)];
    this.used.add(c.item.id);
    return c;
  }

  answer(d: number, ok: boolean): void {
    this.answers.push({ d, ok });
    this.level = Math.max(1, Math.min(5, this.level + (ok ? 1 : -1)));
  }

  /** Geschätzte sichere Stufe 1..5 */
  result(): number {
    const last = this.answers.slice(-8);
    if (!last.length) return 1;
    const right = last.filter(a => a.ok).map(a => a.d);
    const wrong = last.filter(a => !a.ok).map(a => a.d);
    const hi = right.length ? Math.max(...right) : 0;
    const lo = wrong.length ? Math.min(...wrong) : 6;
    const est = right.length ? (Math.min(hi, lo - 0.5) + right.reduce((a, b) => a + b, 0) / right.length) / 2 : 1;
    return Math.max(1, Math.min(5, Math.round(est)));
  }

  stufe(): Profile['stufe'] {
    const r = this.result();
    return r <= 1 ? 'entdecker' : r <= 2 ? 'fortgeschritten' : r <= 4 ? 'profi' : 'weltmeister';
  }

  /** Bekanntes vormerken: Karten leichter Länder in Kasten 2 (nicht höher – ehrlich bleiben). */
  apply(p: Profile, all: Card[]): number {
    const lvl = this.result();
    let n = 0;
    for (const c of all) {
      if (c.item.status !== 'un' || c.item.difficulty > lvl - 1) continue;
      if (!['c2k', 'k2c', 'name', 'loc'].includes(c.dir)) continue;
      const s = p.progress[c.id];
      if (s && s.box >= 2) continue;
      p.progress[c.id] = review(review(s, 3), 3);
      n++;
    }
    return n;
  }
}

// ---------- Detektiv: Hinweise nacheinander ----------

export interface GeoFacts { neighbors: string[]; coast: boolean; centroid: [number, number]; areaKm2: number }

export function detectiveHints(it: PackItem, g: GeoFacts, nameOf: (geoId: string) => string | undefined, rnd = Math.random): string[] {
  const [lon, lat] = g.centroid;
  const h: string[] = [];
  const cont = it.regions.filter(r => r !== 'arktis' && r !== 'nahost');
  const contName: Record<string, string> = { europa: 'in Europa', afrika: 'in Afrika', asien: 'in Asien', ozeanien: 'in Ozeanien', suedamerika: 'in Südamerika', nordamerika: 'in Nordamerika', mittelamerika: 'in Mittelamerika oder der Karibik' };
  h.push(`Ich liege ${Math.abs(lat) < 8 ? 'nahe am Äquator' : lat > 0 ? 'auf der Nordhalbkugel' : 'auf der Südhalbkugel'}${Math.abs(lon) > 3 ? (lon > 0 ? ' und östlich vom Nullmeridian' : ' und westlich vom Nullmeridian') : ''}.`);
  h.push(g.coast ? (g.neighbors.length ? 'Ich habe eine Küste am Meer.' : 'Ich bin eine Insel – oder bestehe aus Inseln.') : 'Ich habe keinen Zugang zum Meer.');
  const a = g.areaKm2;
  h.push(a > 3e6 ? 'Ich bin riesig – eines der größten Länder der Welt.' : a > 8e5 ? 'Ich bin ein großes Land.' : a > 1.5e5 ? 'Ich bin mittelgroß.' : a > 2e4 ? 'Ich bin eher klein.' : 'Ich bin winzig.');
  if (cont.length) h.push(`Du findest mich ${cont.map(c => contName[c]).filter(Boolean).join(' und ')}.`);
  if (g.neighbors.length) {
    const nb = g.neighbors.map(nameOf).filter((x): x is string => !!x);
    if (nb.length) h.push(`Ich habe ${nb.length} ${nb.length === 1 ? 'Nachbarland' : 'Nachbarländer'}, zum Beispiel ${nb[Math.floor(rnd() * nb.length)]}.`);
  }
  // Fakten nur, wenn sie den Namen nicht (auch nicht abgewandelt) verraten
  const stems = [it.name.de, it.name.en, ...it.alt].flatMap(n => n.toLowerCase().split(/[\s-]+/)).filter(w => w.length >= 4 && !['und', 'republik', 'demokratische', 'vereinigte', 'staaten', 'föderierte', 'inseln'].includes(w)).map(w => w.slice(0, 4));
  const safe = (it.trivia ?? []).filter(t => !stems.some(st => t.toLowerCase().includes(st)));
  if (safe.length) h.push(safe[Math.floor(rnd() * safe.length)]);
  if (it.capitals[0]) h.push(`Meine Hauptstadt beginnt mit „${it.capitals[0].name.de[0]}“.`);
  h.push(`Mein Name beginnt mit „${it.name.de[0]}“ und hat ${it.name.de.replace(/[^\p{L}]/gu, '').length} Buchstaben.`);
  return h;
}

// ---------- Abzeichen ----------

export interface BadgeDef { id: string; name: string; desc: string; icon: string; check: (p: Profile, ctx: BadgeCtx) => boolean }
export interface BadgeCtx { cards: Card[]; volcanoCount: number; landmarkCount: number }

const regionCaps = (region: string, name: string, icon: string): BadgeDef => ({
  id: 'caps-' + region, name, icon,
  desc: `Alle Hauptstädte ${name.replace(/^.*?– /, '')} sicher (Kasten 3+)`,
  check: (p, c) => {
    const cs = c.cards.filter(x => x.dir === 'c2k' && x.item.status === 'un' && x.item.regions.includes(region as any));
    return cs.length > 0 && cs.every(x => (p.progress[x.id]?.box ?? 0) >= 3);
  },
});

export const BADGES: BadgeDef[] = [
  { id: 'erste-runde', name: 'Los geht’s!', desc: 'Die erste Runde gespielt', icon: '🚀', check: p => p.stats.rounds >= 1 },
  { id: 'perfekt', name: 'Fehlerfrei', desc: 'Eine Runde ohne Fehler', icon: '🎯', check: p => p.stats.perfectRounds >= 1 },
  { id: 'perfekt-10', name: 'Perfektionist', desc: '10 fehlerfreie Runden', icon: '💎', check: p => p.stats.perfectRounds >= 10 },
  { id: 'hundert', name: 'Hundert richtig', desc: '100 richtige Antworten', icon: '💯', check: p => p.stats.correct >= 100 },
  { id: 'tausend', name: 'Weltwissen', desc: '1000 richtige Antworten', icon: '🏆', check: p => p.stats.correct >= 1000 },
  { id: 'serie-3', name: 'Dranbleiber', desc: '3 Reisetage gesammelt', icon: '🔥', check: p => p.days.length >= 3 },
  { id: 'serie-7', name: 'Stammgast', desc: '20 Reisetage gesammelt', icon: '📅', check: p => p.days.length >= 20 },
  { id: 'serie-30', name: 'Alter Hase', desc: '50 Reisetage gesammelt', icon: '🌙', check: p => p.days.length >= 50 },
  { id: 'level-5', name: 'Level 5', desc: 'Level 5 erreicht', icon: '⭐', check: p => levelFromXp(p.xp).level >= 5 },
  { id: 'level-10', name: 'Level 10', desc: 'Level 10 erreicht', icon: '🌟', check: p => levelFromXp(p.xp).level >= 10 },
  { id: 'tages-1', name: 'Tagesheld', desc: 'Eine Tageschallenge geschafft', icon: '☀️', check: p => Object.keys(p.daily).length >= 1 },
  { id: 'tages-10', name: 'Challenge-Profi', desc: '10 Tageschallenges', icon: '🗓️', check: p => Object.keys(p.daily).length >= 10 },
  { id: 'vulkan', name: 'Vulkanforscher', desc: 'Alle Vulkane angeklickt', icon: '🌋', check: (p, c) => p.stats.volcanoes.length >= c.volcanoCount },
  { id: 'entdecker', name: 'Weltentdecker', desc: '15 Wahrzeichen und Tiere entdeckt', icon: '🧭', check: p => p.stats.landmarks.length >= 15 },
  { id: 'alles-entdeckt', name: 'Alles gesehen', desc: 'Alle Wahrzeichen und Tiere entdeckt', icon: '🗺️', check: (p, c) => p.stats.landmarks.length >= c.landmarkCount },
  { id: 'detektiv', name: 'Meisterdetektiv', desc: '10 Länder im Detektiv-Modus erraten', icon: '🕵️', check: p => p.stats.detective >= 10 },
  { id: 'pilot', name: 'Pilot', desc: '10 Flugreisen gemeistert', icon: '✈️', check: p => p.stats.flights >= 10 },
  { id: 'duell', name: 'Herausforderer', desc: 'Ein Duell gespielt', icon: '⚔️', check: p => p.stats.duels >= 1 },
  { id: 'wahre-groesse', name: 'Größen-Checker', desc: 'Wahre Größe 5-mal ausprobiert', icon: '📏', check: p => p.stats.trueSize >= 5 },
  { id: 'flaggen', name: 'Flaggenkenner', desc: '50 Flaggen sicher (Kasten 3+)', icon: '🏳️', check: (p, c) => c.cards.filter(x => x.dir === 'f2c' && (p.progress[x.id]?.box ?? 0) >= 3).length >= 50 },
  { id: 'etappe-1', name: 'Reisefieber', desc: 'Die erste Etappe der Weltreise geschafft', icon: '🎒', check: p => CHAPTERS.some(c => chapterDone(p, c) === 4) },
  { id: 'etappe-alle', name: 'Weltreisende', desc: 'Alle Etappen der Weltreise geschafft', icon: '🧳', check: p => CHAPTERS.every(c => chapterDone(p, c) === 4) },
  { id: 'puzzle', name: 'Puzzle-Profi', desc: '10 Länder-Puzzles gelöst', icon: '🧩', check: p => p.stats.puzzles >= 10 },
  { id: 'lehrer', name: 'Guter Lehrer', desc: 'Deinem Begleiter 30-mal geholfen', icon: '🍎', check: p => p.stats.checks >= 30 },
  { id: 'schatz', name: 'Schatzsucher', desc: '25 Schätze gefunden', icon: '💰', check: p => p.stats.quests >= 25 },
  { id: 'labor', name: 'Weltforscher', desc: 'Alle vier Versuche im Weltlabor gemacht', icon: '🔬', check: p => p.stats.labs.length >= 4 },
  { id: 'tage-10', name: 'Vielgereist', desc: '10 Reisetage – egal, ob mit Pause', icon: '🌤️', check: p => p.days.length >= 10 },
  regionCaps('europa', 'Europa-Profi – Europas', '🏰'),
  regionCaps('afrika', 'Afrika-Profi – Afrikas', '🦁'),
  regionCaps('asien', 'Asien-Profi – Asiens', '🐼'),
  regionCaps('suedamerika', 'Südamerika-Profi – Südamerikas', '🦙'),
  regionCaps('nordamerika', 'Nordamerika-Profi – Nordamerikas', '🦅'),
  regionCaps('mittelamerika', 'Karibik-Profi – Mittelamerikas und der Karibik', '🏝️'),
  regionCaps('ozeanien', 'Ozeanien-Profi – Ozeaniens', '🦘'),
  { id: 'welt', name: 'Weltmeister', desc: 'Alle 193 Hauptstädte sicher', icon: '🌍', check: (p, c) => c.cards.filter(x => x.dir === 'c2k' && x.item.status === 'un').every(x => (p.progress[x.id]?.box ?? 0) >= 3) },
];

/** Neu verdiente Abzeichen eintragen und zurückgeben. */
export function awardBadges(p: Profile, ctx: BadgeCtx, now = Date.now()): BadgeDef[] {
  const out: BadgeDef[] = [];
  for (const b of BADGES) {
    if (p.badges[b.id]) continue;
    if (b.check(p, ctx)) { p.badges[b.id] = now; out.push(b); }
  }
  return out;
}
