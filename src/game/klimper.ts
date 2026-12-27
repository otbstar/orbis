// Sanftes Hintergrund-Geklimper: Glöckchen-Melodie im festen Takt über Streichern und Bass.
// Reine Logik ohne Audio – die Klangerzeugung steckt in src/ui/ambient.ts.
// Version 1.2 – Änderungshistorie:
// 1.2 (2026-12-27) rhythmisch und harmonisch an den Streichern: Achtelraster (Tempo 60), Rhythmusmuster je Takt,
//                  betonte Schläge nur Akkordtöne, dazwischen gelegentlich Durchgangstöne aus C-Dur
// 1.1 (2026-12-27) sanfte Streicher: Akkordteppich (drei Töne) bei jedem Akkordwechsel
// 1.0 (2026-12-27) Erstfassung (0.4.0)

export type KlimperMood = 'ruhig' | 'spiel';

export interface KlimperNote {
  /** Startzeit in Sekunden ab Beginn */
  t: number;
  /** MIDI-Tonhöhe (60 = c') */
  midi: number;
  /** Anschlagstärke 0..1 */
  vel: number;
  /** Stereo-Position -1..1 */
  pan: number;
  /** Ausklingzeit in Sekunden */
  dur: number;
  kind: 'bell' | 'bass' | 'pad';
}

/** C-Dur-Tonleiter – Durchgangstöne stammen nur daraus */
export const SCALE = [0, 2, 4, 5, 7, 9, 11];
/** Akkordfolge C – a – F – G (Grundton, Akkordtöne als Tonklassen) */
export const CHORDS: { root: number; tones: number[] }[] = [
  { root: 0, tones: [0, 4, 7] },
  { root: 9, tones: [9, 0, 4] },
  { root: 5, tones: [5, 9, 0] },
  { root: 7, tones: [7, 11, 2] },
];
/** Tonumfang der Melodie: g' bis e''' */
export const LOW = 67, HIGH = 88;
/** Achtel in Sekunden (Tempo 60), Takt = 8 Achtel, Akkord = 2 Takte */
export const EIGHTH = 0.5, BAR = 8 * EIGHTH, CHORD_BARS = 2;

/** Rhythmusmuster: Achtel-Positionen 0..7 im Takt; 0 und 4 sind die betonten Schläge */
const PATTERNS: Record<KlimperMood, { first: number[][]; second: number[][] }> = {
  // erster Takt des Akkords etwas bewegter, zweiter ruhiger und oft mit Pause am Ende (Atemzug)
  ruhig: {
    first: [[0, 2, 4, 6], [0, 3, 4, 6], [0, 2, 4, 5, 6], [0, 2, 3, 4, 6]],
    second: [[0, 2, 4], [0, 4, 6], [0, 2, 4, 6], [0, 3, 4]],
  },
  spiel: {
    first: [[0, 4], [0, 6], [0, 4, 6]],
    second: [[0], [4], [0, 4]],
  },
};

/** Kleiner, reproduzierbarer Zufallsgenerator (mulberry32) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (pcs: number[]) => Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i).filter(m => pcs.includes(m % 12));

/** Endloser Notenstrom im Takt; die Stimmung lässt sich jederzeit wechseln und wirkt ab dem nächsten Takt. */
export class Klimper {
  mood: KlimperMood = 'ruhig';
  private bar = 0;
  private last = 76; // e''
  private repeats = 0;
  private queue: KlimperNote[] = [];

  constructor(private rnd: () => number = Math.random) {}

  chordAt(bar: number) { return CHORDS[Math.floor(bar / CHORD_BARS) % CHORDS.length]; }

  /** nächste Note (zeitlich aufsteigend) */
  next(): KlimperNote {
    while (!this.queue.length) this.fillBar();
    return this.queue.shift()!;
  }

  private fillBar(): void {
    const r = this.rnd, b = this.bar++, t0 = b * BAR, chord = this.chordAt(b);
    const quiet = this.mood === 'spiel' ? 0.8 : 1;
    if (b % CHORD_BARS === 0) {
      // Akkordwechsel: weicher Basston und Streicher, die bis in den nächsten Akkord hinein halten
      this.queue.push({ t: t0, midi: 48 + chord.root, vel: 0.55 * quiet, pan: 0, dur: 5, kind: 'bass' });
      for (const m of padVoicing(chord.tones)) this.queue.push({ t: t0, midi: m, vel: 0.5 * quiet, pan: (m % 3 - 1) * 0.35, dur: BAR * CHORD_BARS + 1.5, kind: 'pad' });
    }
    const set = PATTERNS[this.mood][b % CHORD_BARS === 0 ? 'first' : 'second'];
    const pattern = set[Math.floor(r() * set.length)];
    for (const slot of pattern) {
      const strong = slot % 4 === 0;
      const midi = this.pick(chord.tones, strong);
      const vel = ((strong ? 0.7 : 0.52) + r() * 0.12) * quiet;
      this.queue.push({ t: t0 + slot * EIGHTH, midi, vel, pan: (r() - 0.5) * 1.1, dur: strong ? 3 : 2.2, kind: 'bell' });
    }
  }

  /** Melodieton: auf betonten Schlägen ein Akkordton, sonst meist auch, manchmal ein Durchgangston; kleine Schritte */
  private pick(tones: number[], strong: boolean): number {
    const r = this.rnd;
    const passing = !strong && r() < 0.25;
    const pool = passing ? range(SCALE).filter(m => !tones.includes(m % 12) && Math.abs(m - this.last) <= 2) : range(tones);
    const cand = (pool.length ? pool : range(tones)).filter(m => Math.abs(m - this.last) <= 7 && !(m === this.last && this.repeats >= 1));
    const sorted = (cand.length ? cand : range(tones)).sort((a, b) => Math.abs(a - this.last) - Math.abs(b - this.last));
    const near = sorted.slice(0, 3);
    const m = near[Math.floor(r() * near.length)];
    this.repeats = m === this.last ? this.repeats + 1 : 0;
    this.last = m;
    return m;
  }
}

/** Alle Noten bis `seconds` (für Tests und die Hörprobe) */
export function compose(seconds: number, mood: KlimperMood = 'ruhig', seed = 1): KlimperNote[] {
  const k = new Klimper(rng(seed));
  k.mood = mood;
  const out: KlimperNote[] = [];
  for (let n = k.next(); n.t < seconds; n = k.next()) out.push(n);
  return out;
}

/** Akkordtöne in enger Lage zwischen f (53) und f' (65) */
export function padVoicing(tones: number[]): number[] {
  return tones.map(pc => { let m = 48 + pc; while (m < 53) m += 12; return m; }).sort((a, b) => a - b);
}

export function midiToHz(m: number): number { return 440 * Math.pow(2, (m - 69) / 12); }
