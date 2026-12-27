// Gemeinsame Grundlage der Mitmach-Spiele (0.3)
// 0.3.2 (2026-12-27) shell() setzt auch das Ausblenden der Hauptstädte zurück
import type { App } from './app';
import type { PackItem } from '../game/types';
import type { World } from '../game/handson';
import { completeStation, markDay, nextStep, stamp, stationsOf, stationKey, STATION_NAME, type Chapter, type StationKind } from '../game/journey';
import { dayKey } from '../game/profiles';
import { areaKm2, hasCoast, latSpans, neighbors, silhouette } from '../globe/geo';
import { clear, h, icon } from './dom';
import { resay, says, type Mood } from './mascot';
import { play as sound } from './sound';
import { speak, stopSpeaking } from './speech';

/** Alles, was den Globus gerade „besitzt“: Abfragerunde oder Mitmach-Spiel */
export interface Activity {
  onGlobeClick(geoId: string | null, lon: number, lat: number): void;
  onKey(e: KeyboardEvent, typing: boolean): boolean;
  begin(): void;
  /** Farben neu zeichnen (Hell/Dunkel gewechselt) */
  repaint?(): void;
}

export interface JourneyRef { chapter: Chapter; station: StationKind }

export function worldOf(app: App): World {
  return { items: app.pack.items, neighbors: g => neighbors().get(g) ?? [], byGeo: g => app.byGeo.get(g), area: areaKm2, coast: hasCoast, latSpans };
}

export function shape(geoId: string, size = 64, cls = ''): HTMLElement {
  return h('span', { class: 'shape ' + cls, html: `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><path d="${silhouette(geoId, size)}"/></svg>` });
}

/** Knöpfe nach einer Station: weiter auf der Reise, sonst zurück zur Karte */
export function journeyButtons(app: App, j: JourneyRef): HTMLElement[] {
  const p = app.profile;
  const open = stationsOf(j.chapter).find(k => !p.journey[stationKey(j.chapter, k)]);
  const n = open ? { chapter: j.chapter, station: open } : nextStep(p);
  return [
    ...(n ? [h('button', { class: 'btn primary big wide', id: 'nextStation', onclick: () => app.startStation(n.chapter, n.station) }, open ? `Weiter: ${STATION_NAME[n.station]}` : `Nächste Etappe: ${n.chapter.name}`)] : []),
    h('button', { class: 'btn wide', onclick: () => app.renderJourney(j.chapter) }, 'Zur Reisekarte'),
  ];
}

export abstract class Base implements Activity {
  protected bubble!: HTMLElement;
  protected body!: HTMLElement;
  protected prog!: HTMLElement;
  protected newStamps: PackItem[] = [];
  protected over = false;
  private timers: number[] = [];
  protected touched = false;

  constructor(protected app: App, readonly j?: JourneyRef) {}

  abstract begin(): void;
  onGlobeClick(_g: string | null, _lon: number, _lat: number): void {}
  onKey(e: KeyboardEvent, _typing: boolean): boolean {
    if (e.key === 'Escape') { e.preventDefault(); void this.quit(); return true; }
    return false;
  }

  protected get p() { return this.app.profile; }
  protected get alive(): boolean { return this.app.play === (this as Activity) && !this.over; }
  protected later(fn: () => void, ms: number): void { this.timers.push(window.setTimeout(() => { if (this.alive) fn(); }, ms)); }

  /** Grundgerüst: Kopf mit Fortschrittspunkten, Begleiter, Inhalt */
  protected shell(title: string, text: string, mood: Mood = 'ruhig'): void {
    this.app.suppressLabels = false;
    this.app.suppressCapitals = false;
    document.getElementById('layers')!.hidden = true;
    this.prog = h('span', { class: 'dots' });
    this.bubble = says(this.p, text, mood);
    this.bubble.setAttribute('aria-live', 'polite');
    this.body = h('div', { class: 'abody' });
    this.app.showPanel(
      h('div', { class: 'qhead' }, h('button', { class: 'btn ghost icon-only', 'aria-label': 'Beenden', title: 'Beenden (Esc)', onclick: () => void this.quit() }, icon('close')),
        h('div', { class: 'ahead' }, h('b', null, title), this.j ? h('small', { class: 'muted' }, this.j.chapter.name) : null), this.prog),
      this.bubble, this.body);
    if (this.p.settings.speak) speak(text);
  }
  protected say(text: string | Node | (string | Node)[], mood: Mood = 'ruhig'): void {
    resay(this.bubble, this.p, text, mood);
    if (this.p.settings.speak) speak([...(this.bubble.querySelector('.bubble')?.childNodes ?? [])].filter(n => !(n as HTMLElement).classList?.contains('sr-only')).map(n => n.textContent).join(' '));
  }
  protected dots(n: number, of: number): void {
    clear(this.prog);
    this.prog.setAttribute('aria-label', `${n} von ${of}`);
    this.prog.setAttribute('role', 'img');
    for (let i = 0; i < of; i++) this.prog.append(h('i', { class: i < n ? 'on' : i === n ? 'now' : '' }));
  }
  protected stampFor(i: PackItem): void {
    this.touched = true;
    if (stamp(this.p, i.id)) this.newStamps.push(i);
  }
  protected clearBody(...c: (Node | null)[]): void { clear(this.body); this.body.append(...c.filter((x): x is Node => !!x)); }

  private booked: { whole: boolean } | null = null;
  /** Ergebnis sofort verbuchen – auch wenn jemand vor der Auswertung aussteigt */
  protected book(xp = 0): void {
    if (this.booked) return;
    const p = this.p;
    p.xp += xp;
    markDay(p, dayKey());
    this.booked = { whole: this.j ? completeStation(p, this.j.chapter, this.j.station) : false };
    p.history.push({ t: Date.now(), mode: 'mitmach', total: 0, right: 0 });
    if (p.history.length > 200) p.history.splice(0, p.history.length - 200);
    void this.app.save();
  }

  /** Aufräumen, wenn das Spiel verlassen wird */
  protected cleanup(): void {}
  private leave(): void {
    this.over = true;
    this.timers.forEach(clearTimeout);
    stopSpeaking();
    this.cleanup();
    this.app.endActivity();
  }

  async quit(): Promise<void> {
    if (!this.alive) return;
    this.leave();
    if (this.touched) { markDay(this.p, dayKey()); await this.app.save(); }
    if (this.j) this.app.renderJourney(this.j.chapter); else this.app.renderHome();
  }

  protected finish(title: string, text: string | (string | Node)[], again: () => void, opts: { xp?: number; extra?: Node | null; mood?: Mood; keepGlobe?: boolean } = {}): void {
    if (!this.alive) return;
    const hl = this.app.highlights;
    this.leave();
    if (opts.keepGlobe) this.app.setHighlights(hl);
    const p = this.p;
    this.book(opts.xp);
    const whole = this.booked!.whole;
    sound(this.newStamps.length ? 'stamp' : 'right');
    this.app.checkBadges();
    if (whole) this.app.confetti();
    void this.app.save();
    this.app.showPanel(
      h('div', { class: 'done' },
        h('h2', null, whole ? `Etappe geschafft: ${this.j!.chapter.name}!` : title),
        says(p, text, opts.mood ?? 'froh'),
        opts.extra ?? null,
        stampRow(this.newStamps)),
      h('div', { class: 'stack' }, ...(this.j ? journeyButtons(this.app, this.j) : [
        h('button', { class: 'btn primary big wide', onclick: again }, 'Noch einmal'),
        h('button', { class: 'btn wide', onclick: () => this.app.renderHome() }, 'Übersicht')])));
    (this.app.panel.querySelector('.stack .btn') as HTMLElement | null)?.focus({ preventScroll: true });
  }
}

export function stampRow(list: PackItem[]): HTMLElement | null {
  if (!list.length) return null;
  return h('div', { class: 'newstamps' }, h('p', null, h('b', null, list.length === 1 ? 'Ein neuer Stempel im Reisepass' : `${list.length} neue Stempel im Reisepass`)),
    h('div', { class: 'stamps' }, list.slice(0, 14).map((i, k) => h('span', { class: 'stampi c' + (k % 4), style: `animation-delay:${0.15 + k * 0.09}s` }, shape(i.geoId, 48), h('small', null, i.name.de)))));
}
