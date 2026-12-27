// Kurze, synthetisch erzeugte Klänge (keine Audiodateien). Abschaltbar pro Profil.
// 0.4.0 (2026-12-27) audioCtx(): ein gemeinsamer AudioContext für Effekte und Hintergrund-Geklimper
let ctx: AudioContext | null = null;

/** gemeinsamer AudioContext; create = true legt ihn an (erst nach einer Bedienung sinnvoll) */
export function audioCtx(create = false): AudioContext | null {
  if (!ctx && create) { try { ctx = new AudioContext(); } catch { ctx = null; } }
  return ctx;
}
export let soundOn = true;
export function setSound(on: boolean): void { soundOn = on; }

function tone(freq: number, t0: number, dur: number, type: OscillatorType = 'sine', gain = 0.08): void {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime + t0);
  g.gain.setValueAtTime(0, ctx.currentTime + t0);
  g.gain.linearRampToValueAtTime(gain, ctx.currentTime + t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + t0);
  o.stop(ctx.currentTime + t0 + dur + 0.02);
}

export function play(kind: 'right' | 'almost' | 'wrong' | 'level' | 'tick' | 'snap' | 'step' | 'stamp'): void {
  if (!soundOn) return;
  try {
    audioCtx(true);
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    if (kind === 'right') { tone(660, 0, 0.12); tone(990, 0.09, 0.18); }
    else if (kind === 'almost') { tone(620, 0, 0.12); tone(740, 0.1, 0.14); }
    else if (kind === 'wrong') { tone(330, 0, 0.12, 'sine', 0.05); tone(262, 0.1, 0.18, 'sine', 0.05); }
    else if (kind === 'level') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.2)); }
    else if (kind === 'snap') { tone(520, 0, 0.06, 'triangle', 0.09); tone(1040, 0.05, 0.16, 'sine', 0.06); }
    else if (kind === 'step') { tone(392, 0, 0.07, 'triangle', 0.07); tone(523, 0.06, 0.1, 'triangle', 0.06); }
    else if (kind === 'stamp') { tone(130, 0, 0.12, 'triangle', 0.14); tone(784, 0.1, 0.22, 'sine', 0.05); }
    else tone(880, 0, 0.04, 'square', 0.02);
  } catch { /* Audio nicht verfügbar */ }
}
