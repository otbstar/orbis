// Weltlabor (0.3): vier Versuche zum Anfassen. Muster: erst vermuten, dann ausprobieren, dann verstehen.
import type { App } from './app';
import type { PackItem } from '../game/types';
import { Base, shape, worldOf } from './activity';
import { SUN_GOALS, antipode, makeScale, shuffled } from '../game/handson';
import { Nom, acc, inn, nom, verb, von } from '../game/grammar';
import { stufe } from '../game/stufen';
import { areaKm2, countryAt, flightRoute, kmBetween, routePoints } from '../globe/geo';
import { subsolarPoint } from '../globe/sun';
import { h, fmtInt, icon } from './dom';
import { play as sound } from './sound';

export type LabId = 'sonne' | 'tunnel' | 'flug' | 'waage';
export const LABS: { id: LabId; name: string; desc: string; icon: string }[] = [
  { id: 'sonne', name: 'Sonne stellen', desc: 'Dreh an Uhr und Kalender: Wo ist Tag, wo Nacht?', icon: 'sunrise' },
  { id: 'waage', name: 'Länderwaage', desc: 'Welche Länder sind zusammen so groß wie eines?', icon: 'scale' },
  { id: 'tunnel', name: 'Loch durch die Erde', desc: 'Grab dich durch. Wo kommst du raus?', icon: 'dig' },
  { id: 'flug', name: 'Kürzester Weg', desc: 'Warum fliegen Flugzeuge Kurven?', icon: 'plane' },
];

abstract class Lab extends Base {
  abstract id: LabId;
  protected done(title: string, text: string, again: () => void, keepGlobe = false): void {
    if (!this.p.stats.labs.includes(this.id)) this.p.stats.labs.push(this.id);
    this.finish(title, text, again, { xp: 20, keepGlobe });
  }
}

// ---------- Sonne ----------
class SunLab extends Lab {
  id = 'sonne' as const;
  private n = 0;
  private goals = shuffled(SUN_GOALS).slice(0, 4);
  private day = 0;
  private hour = 12;
  private since = 0;
  private solved = false;
  private poll = 0;
  private offset = 0;
  begin(): void {
    this.shell('Sonne stellen', '', 'froh');
    this.offset = this.app.globe.dayNight.offsetHours;
    this.app.sunOverride = true;
    this.app.applyLayers();
    const d = new Date();
    this.day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86_400_000);
    this.hour = d.getUTCHours() + Math.round(d.getUTCMinutes() / 15) / 4;
    this.poll = window.setInterval(() => this.check(), 150);
    this.ask();
  }
  protected cleanup(): void { clearInterval(this.poll); this.app.sunOverride = false; this.app.globe.dayNight.offsetHours = this.offset; }
  private date(): Date { return new Date(Date.UTC(new Date().getFullYear(), 0, 1 + this.day) + this.hour * 3600_000); }
  private ask(): void {
    const g = this.goals[this.n];
    if (!g) { this.done('Sonnenprofi!', 'Du hast die Sonne im Griff. Die Uhrzeit dreht die Erde – und das Datum kippt sie zur Sonne hin oder von ihr weg.', () => this.app.startLab('sonne')); return; }
    this.solved = false;
    this.since = 0;
    // Aufgabe soll nicht schon gelöst sein
    for (let k = 0; k < 24 && g.ok(subsolarPoint(this.date())); k++) { if (k < 12) this.hour = (this.hour + 6) % 24; else { this.day = (this.day + 90) % 365; } if (k === 4) this.day = (this.day + 182) % 365; }
    this.dots(this.n, this.goals.length);
    this.say([h('span', { class: 'claim' }, g.text)], 'denkt');
    this.app.setHighlights([]);
    this.app.globe.setMarkers([{ id: 'ziel', lon: g.at[0], lat: Math.max(-86, Math.min(86, g.at[1])), className: 'pin ziel' }]);
    this.app.globe.flyTo(g.at[0], Math.max(-55, Math.min(55, g.at[1])), 0.95 * this.app.stageScale, 1000);
    const read = h('p', { class: 'read' });
    const upd = () => {
      this.app.globe.dayNight.offsetHours = (this.date().getTime() - Date.now()) / 3600_000;
      const d = this.date();
      read.textContent = `${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr bei uns`;
      this.app.globe.request();
    };
    const slider = (label: string, min: number, max: number, step: number, val: number, set: (v: number) => void, ends: [string, string]) => h('label', { class: 'dial' }, h('b', null, label),
      h('input', { type: 'range', class: 'range', min, max, step, value: String(val), 'aria-label': label, oninput: (e: Event) => { set(+(e.target as HTMLInputElement).value); this.touched = true; upd(); } }), h('span', { class: 'ends' }, h('small', null, ends[0]), h('small', null, ends[1])));
    this.clearBody(
      slider('Uhrzeit', 0, 23.75, 0.25, this.hour, v => (this.hour = v), ['Erde drehen', 'einmal herum']),
      slider('Datum', 0, 364, 1, this.day, v => (this.day = v), ['Januar', 'Dezember']),
      read,
      h('button', { class: 'btn small', onclick: (e: Event) => { (e.currentTarget as HTMLElement).replaceWith(h('p', { class: 'hint' }, g.tip)); } }, icon('bulb'), ' Tipp'));
    upd();
  }
  private check(): void {
    if (!this.alive || this.solved || !this.touched) return;
    const g = this.goals[this.n];
    if (!g || !g.ok(subsolarPoint(this.date()))) { this.since = 0; return; }
    this.since ||= performance.now();
    if (performance.now() - this.since < 600) return;
    this.solved = true;
    sound('right');
    this.dots(this.n + 1, this.goals.length);
    this.say([h('b', null, 'Geschafft! '), g.explain], 'froh');
    this.body.append(h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => { this.n++; this.ask(); } }, 'Weiter'));
  }
}

// ---------- Tunnel ----------
class TunnelLab extends Lab {
  id = 'tunnel' as const;
  private step: 'start' | 'raten' | 'auf' = 'start';
  private a: [number, number] = [0, 0];
  private rounds = 0;
  begin(): void { this.shell('Loch durch die Erde', '', 'froh'); this.start(); }
  private start(): void {
    this.step = 'start';
    this.dots(this.rounds, 3);
    this.app.setHighlights([]);
    this.app.globe.setMarkers([]);
    this.app.globe.setVectors([]);
    this.say(this.rounds ? 'Und jetzt von woanders: Wo graben wir?' : 'Stell dir vor, wir graben mitten durch die Erde, immer geradeaus. Tippe an, wo es losgeht!', 'froh');
    this.clearBody(h('button', { class: 'btn wide', id: 'daheim', onclick: () => this.onGlobeClick('DEU', 10, 51) }, icon('pin'), ' Bei uns in Deutschland'));
  }
  private place(p: [number, number]): string {
    const g = countryAt(p[0], p[1]), i = g ? this.app.byGeo.get(g) : null;
    return i ? inn(i) : g === 'ATA' ? 'in der Antarktis' : g === 'GRL' ? 'in Grönland' : g ? 'an Land' : 'im Meer';
  }
  onGlobeClick(_g: string | null, lon: number, lat: number): void {
    if (this.step === 'start') {
      this.a = [lon, lat];
      this.step = 'raten';
      this.touched = true;
      sound('snap');
      this.app.globe.setMarkers([{ id: 'a', lon, lat, className: 'pin ziel' }]);
      this.say(`Los geht’s ${this.place(this.a)}! Wo kommen wir wohl wieder heraus? Dreh den Globus und tippe deine Vermutung an.`, 'denkt');
      this.clearBody(h('p', { class: 'muted' }, 'Tipp: Auf der anderen Seite ist alles vertauscht – Norden wird Süden.'));
      return;
    }
    if (this.step !== 'raten') return;
    this.step = 'auf';
    const b = antipode(this.a[0], this.a[1]);
    const km = Math.round(kmBetween([lon, lat], b) / 100) * 100;
    this.app.globe.setMarkers([{ id: 'g', lon, lat, className: 'pin tipp' }, { id: 'b', lon: b[0], lat: b[1], className: 'pin ok' }]);
    this.app.globe.setVectors([{ geo: { type: 'LineString', coordinates: routePoints([lon, lat], b, 60) }, stroke: '#12303b', width: 2.5, dash: [3, 8], glow: '#ffffff' }]);
    this.app.globe.flyTo(b[0], b[1], 1.1 * this.app.stageScale, 2200);
    this.rounds++;
    this.dots(this.rounds, 3);
    this.later(() => {
      sound(km < 2500 ? 'right' : 'almost');
      const sea = this.place(b) === 'im Meer';
      this.say([h('b', null, sea ? 'Platsch! ' : 'Hallo Welt! '), `Wir kommen ${this.place(b)} heraus. Deine Vermutung lag rund ${fmtInt(km)} km daneben. ${sea ? 'Das passiert oft: Der größte Teil der Erde ist von Wasser bedeckt.' : this.place(this.a) === 'im Meer' ? 'Vom Wasser aufs Land – trockene Füße!' : 'Land gegenüber von Land – das ist selten!'}`], km < 2500 ? 'froh' : 'staunt');
      this.clearBody(h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => this.rounds >= 3 ? this.done('Durchgegraben!', 'Der Punkt genau gegenüber heißt Antipode. Nord und Süd tauschen sich, und du landest eine halbe Drehung weiter.', () => this.app.startLab('tunnel')) : this.start() }, this.rounds >= 3 ? 'Fertig' : 'Noch ein Loch'));
    }, this.app.globe.reducedMotion ? 50 : 2300);
  }
}

// ---------- Kürzester Weg ----------
class FlightLab extends Lab {
  id = 'flug' as const;
  private n = 0;
  private step: 'raten' | 'auf' = 'raten';
  private a!: PackItem; private b!: PackItem;
  private wasFlat = false;
  begin(): void { this.wasFlat = this.app.globe.isFlat; this.shell('Kürzester Weg', '', 'froh'); this.ask(); }
  protected cleanup(): void { this.app.globe.flyPlane(null); if (this.app.globe.isFlat !== this.wasFlat) this.app.toggleFlat(); }
  private ask(): void {
    this.step = 'raten';
    const pool = this.app.pack.items.filter(i => i.difficulty <= 2 && i.capitals.length === 1 && i.status === 'un');
    const at = (i: PackItem): [number, number] => [i.capitals[0].lon, i.capitals[0].lat];
    // Paare weit im Norden, damit die Krümmung deutlich wird
    for (let k = 0; k < 500; k++) {
      this.a = pool[Math.floor(Math.random() * pool.length)]; this.b = pool[Math.floor(Math.random() * pool.length)];
      const km = this.a === this.b ? 0 : kmBetween(at(this.a), at(this.b));
      if (km > 5500 && km < 11500 && at(this.a)[1] > 30 && at(this.b)[1] > 25) break;
    }
    const A = at(this.a), B = at(this.b);
    if (this.app.globe.isFlat) this.app.toggleFlat();
    this.app.globe.flyPlane(null);
    this.app.globe.setVectors([]);
    this.dots(this.n, 3);
    this.app.setHighlights([]);
    this.app.globe.setMarkers([...this.app.capitalMarkers(this.a), ...this.app.capitalMarkers(this.b)]);
    const m = routePoints(A, B, 2)[1];
    this.app.globe.flyTo(m[0], Math.min(60, m[1]), 1 * this.app.stageScale, 1200);
    this.say(`Wir fliegen von ${this.a.capitals[0].name.de} nach ${this.b.capitals[0].name.de}, so kurz wie möglich. Wo ist wohl die Mitte der Strecke? Tippe sie an!`, 'denkt');
    this.clearBody(h('p', { class: 'muted' }, 'Stell dir ein Gummiband vor, das straff um den Globus gespannt ist.'));
  }
  onGlobeClick(_g: string | null, lon: number, lat: number): void {
    if (this.step !== 'raten') return;
    this.step = 'auf';
    this.touched = true;
    const A: [number, number] = [this.a.capitals[0].lon, this.a.capitals[0].lat], B: [number, number] = [this.b.capitals[0].lon, this.b.capitals[0].lat];
    const r = flightRoute(A, B, 120), m = r.points[60];
    const off = Math.round(Math.min(...r.points.map(p => kmBetween([lon, lat], p))) / 50) * 50;
    this.app.globe.setMarkers([...this.app.capitalMarkers(this.a), ...this.app.capitalMarkers(this.b), { id: 'g', lon, lat, className: 'pin tipp' }, { id: 'm', lon: m[0], lat: m[1], className: 'pin ok' }]);
    this.app.globe.setVectors([{ geo: { type: 'LineString', coordinates: r.points }, stroke: '#12303b', width: 3.5, glow: '#ffffff' }]);
    this.app.globe.flyTo(m[0], m[1], 1.15 * this.app.stageScale, 900);
    this.later(() => this.app.globe.flyPlane(r.points, 3600), 500);
    this.n++;
    this.dots(this.n, 3);
    const over = r.crossed.map(g => this.app.byGeo.get(g)).filter((x): x is PackItem => !!x && x !== this.a && x !== this.b).slice(0, 5);
    sound(off < 600 ? 'right' : 'almost');
    this.say([h('b', null, off < 600 ? 'Sehr gutes Augenmaß! ' : 'Überraschend, oder? '), `Der kürzeste Weg ist rund ${fmtInt(Math.round(kmBetween(A, B) / 100) * 100)} km lang${over.length ? ` und führt über ${over.map(acc).join(', ')}` : ''}. Sieh ihn dir auch auf der flachen Karte an!`], off < 600 ? 'froh' : 'staunt');
    const flat = h('button', { class: 'btn wide', id: 'flachBtn', onclick: () => { this.app.toggleFlat(); const f = this.app.globe.isFlat; flat.textContent = f ? 'Zurück zum Globus' : 'Auf der flachen Karte ansehen'; if (f) this.say('Auf der flachen Karte sieht der Weg krumm aus. Auf dem Globus ist er schnurgerade – die Karte verzerrt, nicht das Flugzeug.', 'froh'); } }, 'Auf der flachen Karte ansehen');
    this.clearBody(flat, h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => this.n >= 3 ? this.done('Gut geflogen!', 'Jetzt weißt du, warum Flugzeuge von Europa nach Amerika so weit im Norden fliegen: Auf der Kugel ist das der kürzeste Weg.', () => this.app.startLab('flug')) : this.ask() }, this.n >= 3 ? 'Fertig' : 'Nächster Flug'));
  }
}

// ---------- Länderwaage ----------
class ScaleLab extends Lab {
  id = 'waage' as const;
  private s: ReturnType<typeof makeScale> = null;
  private on = new Set<PackItem>();
  private round = 0;
  private solved = false;
  begin(): void { this.shell('Länderwaage', '', 'froh'); this.ask(); }
  private ask(): void {
    const w = worldOf(this.app), un = this.app.pack.items.filter(i => i.status === 'un'), d = stufe(this.p.stufe).maxDifficulty;
    this.s = makeScale(w, un.filter(i => i.difficulty <= 2 && areaKm2(i.geoId) > 250_000), un.filter(i => i.difficulty <= Math.min(4, d + 1)));
    if (!this.s) { void this.quit(); return; }
    this.on.clear();
    this.solved = false;
    this.dots(this.round, 3);
    const t = this.s.target;
    this.app.flyToItem(t, 1000);
    this.app.setHighlights([{ ids: [t.geoId], color: '#ffc53d', outline: '#12303b', width: 3 }]);
    this.app.globe.setMarkers([]);
    this.say(`Links liegt ${nom(t)}. Leg rechts so viele Länder dazu, bis die Waage gerade steht!`, 'denkt');
    this.draw();
  }
  private draw(): void {
    const { target: t, choices } = this.s!;
    const goal = areaKm2(t.geoId), sum = [...this.on].reduce((a, i) => a + areaKm2(i.geoId), 0), r = sum / goal;
    const tilt = Math.max(-13, Math.min(13, (r - 1) * 20));
    const side = (i: PackItem, k: number) => { const px = Math.max(12, 62 * Math.sqrt(areaKm2(i.geoId) / goal) * k); return h('span', { style: `width:${px}px;height:${px}px`, title: i.name.de }, shape(i.geoId)); };
    let sc = this.body.querySelector('.scale') as HTMLElement | null;
    if (!sc) {
      sc = h('div', { class: 'scale' }, h('div', { class: 'beam' }, h('div', { class: 'pan l' }, h('div', { class: 'load' }), h('i')), h('div', { class: 'pan r' }, h('div', { class: 'load' }), h('i'))), h('div', { class: 'foot' }));
      this.clearBody(sc, h('p', { class: 'read', id: 'scread', 'aria-live': 'polite' }), h('div', { class: 'pieces', id: 'sctray' }));
      (sc.querySelector('.l .load') as HTMLElement).append(side(t, 1));
    }
    (sc.querySelector('.beam') as HTMLElement).style.setProperty('--tilt', tilt + 'deg');
    const load = sc.querySelector('.r .load') as HTMLElement;
    load.replaceChildren(...[...this.on].map(i => side(i, 1)));
    document.getElementById('scread')!.textContent = this.on.size ? `Zusammen ${Math.round(r * 100)} % ${von(t)}` : 'Die rechte Schale ist noch leer.';
    document.getElementById('sctray')!.replaceChildren(...choices.map(i => h('button', { class: 'piece' + (this.on.has(i) ? ' on' : ''), 'aria-pressed': String(this.on.has(i)), onclick: () => this.toggle(i) }, shape(i.geoId), h('small', null, i.name.de))));
  }
  private toggle(i: PackItem): void {
    if (this.solved) return;
    this.touched = true;
    if (this.on.has(i)) this.on.delete(i); else this.on.add(i);
    sound(this.on.has(i) ? 'snap' : 'tick');
    this.draw();
    (document.querySelectorAll('#sctray .piece')[this.s!.choices.indexOf(i)] as HTMLElement | undefined)?.focus({ preventScroll: true });
    const t = this.s!.target;
    const r = [...this.on].reduce((a, x) => a + areaKm2(x.geoId), 0) / areaKm2(t.geoId);
    this.app.setHighlights([{ ids: [t.geoId], color: '#ffc53d', outline: '#12303b', width: 3 }, { ids: [...this.on].map(x => x.geoId), color: '#0d7377', outline: '#0d7377', width: 2.5 }]);
    if (Math.abs(r - 1) <= 0.08) {
      this.solved = true;
      sound('right');
      this.round++;
      this.dots(this.round, 3);
      this.say([h('b', null, 'Im Gleichgewicht! '), `${Nom(t)} ${verb(t, 'ist')} ungefähr so groß wie ${[...this.on].map(nom).join(' und ')} zusammen.`], 'froh');
      this.body.append(h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => { if (this.round >= 3) { this.done('Ausgewogen!', 'Auf flachen Karten wirken Länder im Norden oft viel zu groß. Auf der Waage sieht man, wie groß sie wirklich sind.', () => this.app.startLab('waage')); } else { this.body.replaceChildren(); this.ask(); } } }, this.round >= 3 ? 'Fertig' : 'Neue Waage'));
      (document.getElementById('nextBtn') as HTMLElement).focus({ preventScroll: true });
    } else if (!this.on.size || r <= 0.75) this.say('Da passt noch einiges auf die rechte Schale.', 'denkt');
    else if (r > 1.08) this.say('Rechts ist es zu schwer. Nimm etwas herunter oder tausche.', 'denkt');
    else this.say('Fast! Ein kleines Land fehlt vielleicht noch.', 'staunt');
  }
}

export function createLab(app: App, id: LabId): Base {
  return id === 'sonne' ? new SunLab(app) : id === 'tunnel' ? new TunnelLab(app) : id === 'flug' ? new FlightLab(app) : new ScaleLab(app);
}

