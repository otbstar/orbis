// Klangerzeugung für das Hintergrund-Geklimper (Web Audio, ohne Audiodateien).
// Noten kommen aus src/game/klimper.ts; hier: Glöckchen-/Kalimba-Stimme, Bass, Echo, Lautstärke, Stimmung.
// Version 1.1 – Änderungshistorie:
// 1.1 (2026-12-27) Streicher-Stimme (zwei leicht verstimmte Sägezähne, Tiefpass, Vibrato, langsames Ein-/Ausblenden)
// 1.0 (2026-12-27) Erstfassung (0.4.0): startet beim ersten Klick/Tastendruck, pausiert bei verborgenem Tab,
//                  leiser während Fragen; renderTo() für Tests und Hörproben (OfflineAudioContext)
import { Klimper, midiToHz, type KlimperMood, type KlimperNote } from '../game/klimper';
import { audioCtx } from './sound';

/** Gesamtpegel bei Lautstärke 100 % – bewusst leise, es soll im Hintergrund bleiben */
const LEVEL = 0.55;
const MOOD_GAIN: Record<KlimperMood, number> = { ruhig: 1, spiel: 0.7 };

interface Chain { input: GainNode; master: GainNode }

/** Signalweg: Stimmen → Eingang → (trocken + Echo mit Tiefpass) → Tiefpass → Master → Ausgang */
function buildChain(ctx: BaseAudioContext): Chain {
  const input = ctx.createGain();
  const master = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass'; tone.frequency.value = 5200; tone.Q.value = 0.3;
  const delay = ctx.createDelay(1.5);
  delay.delayTime.value = 0.36;
  const fb = ctx.createGain(); fb.gain.value = 0.33;
  const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2300;
  const wet = ctx.createGain(); wet.gain.value = 0.32;
  input.connect(tone);
  input.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(tone);
  tone.connect(master).connect(ctx.destination);
  return { input, master };
}

/** eine Note in den Signalweg setzen */
function voice(ctx: BaseAudioContext, out: AudioNode, n: KlimperNote, t0: number): void {
  const f = midiToHz(n.midi);
  const at = t0 + n.t;
  const pan = ctx.createStereoPanner();
  pan.pan.value = n.pan;
  pan.connect(out);
  const part = (freq: number, gain: number, dur: number, type: OscillatorType = 'sine', attack = 0.004) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.00005, at + dur);
    o.connect(g).connect(pan);
    o.start(at); o.stop(at + dur + 0.05);
  };
  if (n.kind === 'bell') {
    const v = 0.24 * n.vel;
    part(f, v, n.dur);                 // Grundton, lang ausklingend
    part(f * 2, v * 0.22, n.dur * 0.5); // Oktave, kürzer
    part(f * 4.2, v * 0.07, 0.35);     // kurzer, leicht unharmonischer Anschlag (Kalimba-Zunge)
  } else if (n.kind === 'pad') {
    // Streicher: zwei leicht verstimmte Sägezähne durch einen weichen Tiefpass, sanftes Vibrato, langsam ein und aus
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.4;
    const g = ctx.createGain();
    const peak = 0.048 * n.vel, end = at + n.dur;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 2.2);
    g.gain.setValueAtTime(peak, end - 2.4);
    g.gain.linearRampToValueAtTime(0, end);
    lp.connect(g).connect(pan);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 4.6 + (n.midi % 5) * 0.15; depth.gain.value = 5; // Cent
    lfo.connect(depth);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      depth.connect(o.detune);
      o.connect(lp); o.start(at); o.stop(end + 0.05);
    }
    lfo.start(at); lfo.stop(end + 0.05);
  } else {
    part(f, 0.17 * n.vel, n.dur, 'sine', 0.35); // weicher, langsam einsetzender Basston
    part(f * 2, 0.034 * n.vel, n.dur * 0.6, 'triangle', 0.4);
  }
}

/** Hörprobe/Test: Geklimper in einen (Offline-)Kontext rendern */
export function renderTo(ctx: BaseAudioContext, seconds: number, mood: KlimperMood = 'ruhig', volume = 0.5, rnd: () => number = Math.random): number {
  const chain = buildChain(ctx);
  chain.master.gain.value = LEVEL * volume * MOOD_GAIN[mood];
  const k = new Klimper(rnd);
  k.mood = mood;
  let count = 0;
  for (let n = k.next(); n.t < seconds; n = k.next()) { voice(ctx, chain.input, n, 0.05); count++; }
  return count;
}

// ---------- Live-Wiedergabe ----------

let chain: Chain | null = null;
let klimper: Klimper | null = null;
let t0 = 0;              // Kontextzeit, zu der der Notenstrom begann
let pending: KlimperNote | null = null;
let timer = 0;
let enabled = false;
let volume = 0.5;
let mood: KlimperMood = 'ruhig';
let unlocked = false;
let scheduled = 0;

function target(): number { return enabled && !document.hidden ? LEVEL * volume * MOOD_GAIN[mood] : 0; }

function ramp(sec = 1.2): void {
  const ctx = audioCtx();
  if (!ctx || !chain) return;
  const g = chain.master.gain;
  g.cancelScheduledValues(ctx.currentTime);
  g.setValueAtTime(g.value, ctx.currentTime);
  g.linearRampToValueAtTime(target(), ctx.currentTime + sec);
}

/** Noten bis 1,5 s im Voraus einplanen */
function tick(): void {
  const ctx = audioCtx();
  if (!ctx || !chain || !klimper) return;
  if (!enabled || document.hidden) return;
  const horizon = ctx.currentTime - t0 + 1.5;
  pending ??= klimper.next();
  // nach einer Pause (verborgener Tab, ausgeschaltet) nicht alles Verpasste auf einmal nachholen
  if (pending.t < ctx.currentTime - t0 - 0.2) { t0 = ctx.currentTime - pending.t + 0.1; }
  while (pending.t < horizon) {
    voice(ctx, chain.input, pending, t0);
    scheduled++;
    pending = klimper.next();
  }
}

function ensureRunning(): void {
  const ctx = audioCtx(true);
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  if (!chain) {
    chain = buildChain(ctx);
    chain.master.gain.value = 0;
    klimper = new Klimper();
    klimper.mood = mood;
    t0 = ctx.currentTime + 0.1;
  }
  if (!timer) timer = window.setInterval(tick, 250);
  ramp();
  tick();
}

/** Einmal beim Start aufrufen: wartet auf die erste Bedienung (Browser erlauben Ton erst danach) */
export function initAmbient(): void {
  const unlock = () => {
    unlocked = true;
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    if (enabled) ensureRunning();
  };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', () => { ramp(document.hidden ? 0.3 : 1.2); if (!document.hidden) tick(); });
}

export function setAmbient(on: boolean, vol: number): void {
  enabled = on;
  volume = Math.max(0, Math.min(1, vol));
  if (on && unlocked) ensureRunning(); else ramp(0.6);
}

export function setAmbientMood(m: KlimperMood): void {
  if (m === mood) return;
  mood = m;
  if (klimper) klimper.mood = m;
  ramp(1.5);
}

/** Zustand für Tests */
export function ambientState(): { enabled: boolean; volume: number; mood: KlimperMood; unlocked: boolean; running: boolean; scheduled: number; gain: number } {
  return { enabled, volume, mood, unlocked, running: !!chain && audioCtx()?.state === 'running', scheduled, gain: target() };
}
