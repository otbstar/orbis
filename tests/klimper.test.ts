// Hintergrund-Geklimper (0.4.0): Takt, Harmonie zu den Streichern, Dichte, Reproduzierbarkeit
import { describe, expect, it } from 'vitest';
import { BAR, CHORDS, CHORD_BARS, EIGHTH, HIGH, Klimper, LOW, SCALE, compose, midiToHz, padVoicing, rng } from '../src/game/klimper';

const chordAtTime = (t: number) => CHORDS[Math.floor(t / (BAR * CHORD_BARS) + 1e-9) % CHORDS.length];

describe('Geklimper', () => {
  it('Alle Töne im Achtelraster, Bass und Streicher genau auf den Akkordwechseln', () => {
    const notes = compose(300, 'ruhig', 7);
    for (const n of notes) expect(Math.abs(n.t / EIGHTH - Math.round(n.t / EIGHTH))).toBeLessThan(1e-9);
    const bass = notes.filter(n => n.kind === 'bass'), pads = notes.filter(n => n.kind === 'pad');
    expect(bass.length).toBe(Math.ceil(300 / (BAR * CHORD_BARS)));
    bass.forEach((b, i) => { expect(b.t).toBeCloseTo(i * BAR * CHORD_BARS); expect(b.midi % 12).toBe(CHORDS[i % 4].root); });
    expect(pads.length).toBe(bass.length * 3);
  });

  it('Harmonisch zu den Streichern: betonte Schläge nur Akkordtöne, sonst Akkord- oder Durchgangstöne aus C-Dur', () => {
    const bells = compose(400, 'ruhig', 3).filter(n => n.kind === 'bell');
    expect(bells.length).toBeGreaterThan(300);
    let chordTones = 0;
    for (const n of bells) {
      const ch = chordAtTime(n.t);
      const slot = Math.round((n.t % BAR) / EIGHTH);
      expect(SCALE).toContain(n.midi % 12);
      expect(n.midi).toBeGreaterThanOrEqual(LOW); expect(n.midi).toBeLessThanOrEqual(HIGH);
      if (slot % 4 === 0) expect(ch.tones).toContain(n.midi % 12);
      if (ch.tones.includes(n.midi % 12)) chordTones++;
    }
    expect(chordTones / bells.length).toBeGreaterThan(0.8);
  });

  it('Jeder Takt beginnt mit einem Ton auf der Eins (ruhig); Melodie in kleinen Schritten', () => {
    const bells = compose(400, 'ruhig', 11).filter(n => n.kind === 'bell');
    const bars = new Set(bells.filter(n => Math.abs(n.t % BAR) < 1e-9).map(n => Math.round(n.t / BAR)));
    expect(bars.size).toBe(100);
    const jumps = bells.slice(1).map((n, i) => Math.abs(n.midi - bells[i].midi));
    expect(Math.max(...jumps)).toBeLessThanOrEqual(7);
    expect(jumps.filter(j => j <= 4).length / jumps.length).toBeGreaterThan(0.75);
  });

  it('Streicher: die drei Akkordtöne eng gelegt, halten bis in den nächsten Akkord', () => {
    const notes = compose(120, 'ruhig', 9);
    const pads = notes.filter(n => n.kind === 'pad'), bass = notes.filter(n => n.kind === 'bass');
    bass.forEach((b, i) => {
      const p = pads.slice(i * 3, i * 3 + 3);
      expect(p.every(x => x.t === b.t)).toBe(true);
      expect(p.map(x => x.midi % 12).sort()).toEqual([...CHORDS[i % 4].tones].sort());
      expect(Math.max(...p.map(x => x.midi)) - Math.min(...p.map(x => x.midi))).toBeLessThan(12);
      expect(p.every(x => x.dur > BAR * CHORD_BARS)).toBe(true);
    });
    expect(padVoicing([7, 11, 2])).toEqual([55, 59, 62]);
  });

  it('Während Fragen deutlich sparsamer und leiser', () => {
    const r = compose(600, 'ruhig', 5).filter(n => n.kind === 'bell');
    const s = compose(600, 'spiel', 5).filter(n => n.kind === 'bell');
    expect(s.length).toBeLessThan(r.length * 0.5);
    const avg = (a: { vel: number }[]) => a.reduce((x, n) => x + n.vel, 0) / a.length;
    expect(avg(s)).toBeLessThan(avg(r));
  });

  it('Gleicher Startwert → gleiche Noten; Stimmungswechsel ab dem nächsten Takt', () => {
    expect(compose(60, 'ruhig', 42)).toEqual(compose(60, 'ruhig', 42));
    expect(compose(60, 'ruhig', 42)).not.toEqual(compose(60, 'ruhig', 43));
    const k = new Klimper(rng(1));
    let n = k.next(); while (n.t < 30) n = k.next();
    k.mood = 'spiel';
    const bells: number[] = [];
    for (let i = 0; i < 60; i++) { const x = k.next(); if (x.kind === 'bell' && x.t >= 36) bells.push(x.t); }
    const gaps = bells.slice(1).map((t, i) => t - bells[i]);
    expect(gaps.length).toBeGreaterThan(5);
    expect(gaps.every(g => g >= 1 - 1e-9)).toBe(true);
  });

  it('Tonhöhe → Frequenz', () => {
    expect(midiToHz(69)).toBeCloseTo(440); expect(midiToHz(60)).toBeCloseTo(261.63, 1);
  });
});
