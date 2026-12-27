// Mitmach-Spiele (0.3): Umschauen, Puzzle, Länderreise, „Stimmt das?“, Schatzsuche.
// Gemeinsam: ausprobieren statt abfragen, beliebig viele Versuche, jede Rückmeldung erklärt etwas.
// 0.3.2 (2026-12-27) „Stimmt das?“ und Schatzsuche blenden je Frage verräterische Ebenen aus (Hauptstädte, Ländernamen)
// 0.3.3 (2026-12-27) Schatzsuche wechselt (abschaltbar) auf die flache Karte und danach zurück
import type { App } from './app';
import type { PackItem } from '../game/types';
import type { PointMarker } from '../globe/renderer';
import type { VecItem } from '../globe/vector';
import { Base, shape, worldOf, type JourneyRef } from './activity';
import { bearingName, isFarBorder, landNeighbors, makeClaims, makeTrip, quests, shortestPath, shuffled, type Claim, type Quest } from '../game/handson';
import { Nom, acc, inn, isPlural, nach, nom, von } from '../game/grammar';
import { review } from '../game/leitner';
import { stufe } from '../game/stufen';
import { countryAt, kmBetween, mainCentroid, mainShape, radiusKm, rotateGeometry } from '../globe/geo';
import { h, icon } from './dom';
import { companion, mascotSvg } from './mascot';
import { play as sound } from './sound';

const fact = (i: PackItem) => i.trivia?.length ? i.trivia[Math.floor(Math.random() * i.trivia.length)] : '';
const itemsOf = (app: App, ids: string[]) => ids.map(id => app.items.get(id)!).filter(Boolean);

function lernstand(app: App, i: PackItem, dir: 'loc' | 'c2k' | 'f2c', g: 1 | 2 | 3): void {
  const c = app.cards.find(x => x.item === i && x.dir === dir);
  if (c) app.profile.progress[c.id] = review(app.profile.progress[c.id], g);
}

function label(i: PackItem, cls = ''): PointMarker {
  return { id: 'pl-' + i.id, lon: i.label[0], lat: i.label[1], className: 'plabel ' + cls, html: `<span>${i.name.de}</span>` };
}

// ---------- Umschauen ----------

export class Explore extends Base {
  private seen = new Set<string>();
  private list: PackItem[];
  constructor(app: App, ids: string[], j?: JourneyRef) { super(app, j); this.list = itemsOf(app, ids); }

  begin(): void {
    this.shell('Umschauen', `${this.j?.chapter.intro ?? ''} Tippe die leuchtenden Länder an!`.trim(), 'froh');
    const v = this.j?.chapter.view;
    if (v) this.app.globe.flyTo(v[0], v[1], v[2] * this.app.stageScale, 1600);
    this.draw();
    this.chips();
  }
  private draw(cur?: PackItem): void {
    this.dots(this.seen.size, this.list.length);
    this.app.setHighlights(this.list.map(i => i === cur ? { ids: [i.geoId], color: '#ffc53d', outline: '#12303b', width: 3.5 } : this.seen.has(i.id) ? { ids: [i.geoId], outline: '#0d7377', width: 2, quiet: true } : { ids: [i.geoId], color: '#ffe08a', outline: '#f2664b', width: 3 }));
    this.app.globe.setMarkers(this.app.smallMarkers());
  }
  private chips(cur?: PackItem): void {
    this.clearBody(
      cur ? h('article', { class: 'postcard' },
        h('div', { class: 'pc-top' }, cur.iso2 ? h('span', { class: 'pc-flag', html: this.app.flagSvg(cur.iso2) }) : null, h('div', null, h('h3', null, cur.name.de), h('p', null, cur.capitals.length ? `Hauptstadt: ${cur.capitals.map(c => c.name.de).join(', ')}` : ''))),
        h('p', null, fact(cur))) : null,
      h('div', { class: 'pieces look' }, this.list.map(i => h('button', { class: 'piece' + (this.seen.has(i.id) ? ' done' : '') + (i === cur ? ' on' : ''), onclick: () => this.visit(i, true) }, shape(i.geoId), h('small', null, this.seen.has(i.id) ? i.name.de : '?')))),
      this.seen.size === this.list.length ? h('button', { class: 'btn primary big wide', id: 'exDone', onclick: () => this.end() }, 'Fertig umgeschaut') : null);
  }
  onGlobeClick(g: string | null): void {
    const i = this.list.find(x => x.geoId === g);
    if (i) { this.visit(i); return; }
    const o = g ? this.app.byGeo.get(g) : null;
    if (o) this.say(`Das ${isPlural(o) ? 'sind' : 'ist'} ${nom(o)}. Schön hier! Die gesuchten Länder leuchten gelb.`);
  }
  private visit(i: PackItem, fly = false): void {
    const neu = !this.seen.has(i.id);
    this.seen.add(i.id);
    this.stampFor(i);
    if (neu) sound('step');
    if (fly) { const c = mainCentroid(i.geoId); this.app.globe.flyTo(c[0], c[1], this.app.globe.view.zoom, 800); }
    this.draw(i);
    this.chips(i);
    const rest = this.list.length - this.seen.size;
    this.say(rest ? `Willkommen ${inn(i)}! ${rest === 1 ? 'Ein Land wartet' : `${rest} Länder warten`} noch.` : 'Du hast alle besucht. Schau dich ruhig noch um – oder weiter geht’s!', rest ? 'ruhig' : 'froh');
  }
  private end(): void { this.finish('Alles gesehen!', 'Jetzt kennst du die Gegend schon ein bisschen. Gleich wird’s kniffliger – aber du darfst so oft probieren, wie du magst.', () => this.app.renderHome(), { xp: 10 }); }
}

// ---------- Puzzle ----------

export class Puzzle extends Base {
  private list: PackItem[];
  private placed = new Set<string>();
  private misses = new Map<string, number>();
  private held: PackItem | null = null;
  private pos: [number, number] | null = null;
  private float: HTMLElement | null = null;
  private help: PackItem | null = null;
  private names: boolean;
  private drag: { x: number; y: number; moved: boolean; touch: boolean } | null = null;

  constructor(app: App, ids: string[], private view: [number, number, number], private title: string, j?: JourneyRef) {
    super(app, j);
    this.list = shuffled(itemsOf(app, ids));
    this.names = stufe(app.profile.stufe).maxDifficulty <= 3;
  }

  begin(): void {
    this.shell('Puzzle', 'Zieh ein Land auf den Globus. Wenn es passt, rastet es ein. Probier einfach!', 'froh');
    this.app.suppressLabels = true;
    this.app.applyLayers();
    this.app.globe.setCrosshair(false);
    this.app.globe.flyTo(this.view[0], this.view[1], this.view[2] * this.app.stageScale, 1400);
    this.app.globe.setMarkers([]);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    this.tray();
    this.paint();
  }
  protected cleanup(): void {
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    this.float?.remove();
    this.app.setMapStyle(null);
    this.app.globe.setCrosshair(false);
  }

  repaint(): void { this.paint(); }
  private paint(): void {
    const ids = new Map(this.list.map(i => [i.geoId, i]));
    const dark = this.app.dark;
    this.app.setMapStyle({
      key: 'puzzle|' + [...this.placed].join() + dark,
      fill: (id, c) => {
        const i = ids.get(id);
        if (!i) return { color: dark ? '#35525b' : '#b9cfc9', alpha: 1 };
        return this.placed.has(i.id) ? { color: this.app.politicalColor(c), alpha: 1 } : { color: dark ? '#0f2d38' : '#fff8e6', alpha: 1 };
      },
    });
    this.vectors();
    this.dots(this.placed.size, this.list.length);
    this.app.globe.setMarkers([...this.list.filter(i => this.placed.has(i.id)).map(i => label(i))]);
  }

  private vectors(): void {
    const v: VecItem[] = [];
    const open = this.list.filter(i => !this.placed.has(i.id));
    for (const i of open) v.push({ geo: mainShape(i.geoId)!, stroke: i === this.help ? '#f2664b' : this.app.dark ? '#7fa9ae' : '#5c8a8c', width: i === this.help ? 4 : 1.5, dash: i === this.help ? undefined : [4, 5], glow: i === this.help ? '#ffc53d' : undefined });
    if (this.held && this.pos) {
      const g = rotateGeometry(mainShape(this.held.geoId)!, mainCentroid(this.held.geoId), this.pos);
      v.push({ geo: g, fill: 'rgba(255, 197, 61, .92)', stroke: '#12303b', width: 2, lift: true });
    }
    this.app.globe.setVectors(v);
  }

  private tray(): void {
    const open = this.list.filter(i => !this.placed.has(i.id));
    this.clearBody(
      h('div', { class: 'pieces', role: 'group', 'aria-label': 'Puzzleteile' }, open.map(i => {
        const b = h('button', { class: 'piece' + (i === this.held ? ' on' : ''), 'data-id': i.id, 'aria-pressed': String(i === this.held), 'aria-label': this.names ? i.name.de : 'Puzzleteil', onkeydown: (e: KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault(); e.stopPropagation();
          this.pick(i);
          this.app.globe.setCrosshair(true);
          this.say('Dreh den Globus mit den Pfeiltasten und leg das Teil mit Enter in der Mitte ab.');
          (this.app.globe.el.querySelector('.globe-canvas') as HTMLElement | null)?.focus();
        } }, shape(i.geoId), h('small', null, this.names ? i.name.de : '?'));
        b.addEventListener('pointerdown', e => {
          e.preventDefault();
          this.pick(i);
          this.drag = { x: e.clientX, y: e.clientY, moved: false, touch: e.pointerType !== 'mouse' };
        });
        return b;
      })),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn small', onclick: () => this.hint() }, icon('bulb'), ' Hilf mir'),
        h('label', { class: 'row slim' }, h('input', { type: 'checkbox', checked: this.names, onchange: (e: Event) => { this.names = (e.target as HTMLInputElement).checked; this.tray(); } }), 'Namen zeigen')));
  }

  private pick(i: PackItem): void {
    this.held = i;
    this.help = null;
    this.body.querySelectorAll<HTMLElement>('.piece').forEach(b => { b.classList.toggle('on', b.dataset.id === i.id); b.setAttribute('aria-pressed', String(b.dataset.id === i.id)); });
    this.vectors();
  }

  private over_(x: number, y: number): boolean {
    const r = this.app.globe.el.getBoundingClientRect(), q = this.app.panel.getBoundingClientRect();
    const inR = (b: DOMRect) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    return inR(r) && !inR(q);
  }
  private move = (e: PointerEvent): void => {
    if (!this.held) return;
    if (this.drag) { if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 6) this.drag.moved = true; if (!this.drag.moved) return; }
    else if (e.pointerType !== 'mouse') return;
    const lift = this.drag?.touch ? 46 : 0; // der Finger soll das Teil nicht verdecken
    const on = this.over_(e.clientX, e.clientY);
    this.pos = on ? this.app.globe.pick(e.clientX, e.clientY - lift) : null;
    if (this.drag && !this.pos) {
      if (!this.float) { this.float = shape(this.held.geoId, 64, 'float'); document.body.appendChild(this.float); }
      this.float.style.transform = `translate(${e.clientX}px, ${e.clientY - lift}px)`;
    } else { this.float?.remove(); this.float = null; }
    this.vectors();
  };
  private up = (e: PointerEvent): void => {
    const d = this.drag;
    this.drag = null;
    if (e.type === 'pointercancel') { // Browser hat die Geste zum Blättern übernommen
      this.float?.remove(); this.float = null; this.pos = null;
      if (d) { this.held = null; this.tray(); this.vectors(); }
      return;
    }
    this.float?.remove(); this.float = null;
    if (!d || !this.held) return;
    if (!d.moved) { this.say('Gut, das Teil hängt jetzt an deiner Hand. Tippe auf den Globus, wo es hingehört.'); return; }
    const pos = e.type === 'pointerup' && this.over_(e.clientX, e.clientY) ? this.app.globe.pick(e.clientX, e.clientY - (d.touch ? 46 : 0)) : null;
    if (pos) this.drop(pos);
    else { this.pos = null; this.vectors(); }
  };

  onGlobeClick(_g: string | null, lon: number, lat: number): void {
    if (!this.held) { this.say('Nimm dir zuerst ein Puzzleteil.'); return; }
    this.drop([lon, lat]);
  }

  private drop(pos: [number, number]): void {
    const i = this.held!;
    const home = mainCentroid(i.geoId);
    const km = kmBetween(pos, home);
    const easy = this.p.stufe === 'entdecker' ? 1.35 : 1;
    const near = [...this.list].sort((a, b) => kmBetween(pos, mainCentroid(a.geoId)) - kmBetween(pos, mainCentroid(b.geoId)))[0];
    const r = radiusKm(i.geoId);
    const fits = countryAt(pos[0], pos[1]) === i.geoId || km < Math.max(90, r * 0.45) * easy || (near === i && km < Math.max(260, r * 0.9) * easy);
    this.touched = true;
    this.pos = null;
    if (fits) {
      const n = this.misses.get(i.id) ?? 0;
      this.placed.add(i.id);
      this.held = null; this.help = null;
      lernstand(this.app, i, 'loc', n === 0 ? 3 : n < 3 ? 2 : 1);
      this.stampFor(i);
      sound('snap');
      this.paint();
      this.app.setHighlights([{ ids: [i.geoId], outline: '#ffc53d', width: 5 }]);
      this.later(() => this.app.setHighlights([]), 900);
      this.tray();
      const f = fact(i);
      this.say([h('b', null, `${Nom(i)} ${isPlural(i) ? 'passen' : 'passt'}! `), f], 'froh');
      if (this.placed.size === this.list.length) { this.p.stats.puzzles++; this.book(10 + this.list.length * 4); this.later(() => {
        const first = this.list.filter(x => !this.misses.get(x.id)).length;
        this.finish('Puzzle gelöst!', first === this.list.length ? 'Jedes Teil auf Anhieb – du hast die Karte richtig im Kopf!' : `${first} von ${this.list.length} Teilen saßen sofort. Bei den anderen hast du so lange probiert, bis es passte – genau so lernt man das.`,
          () => this.app.startPuzzle(this.view, this.list.map(x => x.id), this.title));
      }, 2600); }
      return;
    }
    const n = (this.misses.get(i.id) ?? 0) + 1;
    this.misses.set(i.id, n);
    sound('tick');
    const dir = bearingName(pos, home), who = this.names ? Nom(i) : 'Das Teil';
    const verb = this.names && isPlural(i) ? 'gehören' : 'gehört';
    if (n >= 2) { this.help = i; this.say(`${who} ${verb} weiter nach ${dir}. Ich zeige dir den Platz.`, 'denkt'); }
    else this.say(km < r * 1.8 ? `Ganz nah dran! Noch ein kleines Stück nach ${dir}.` : `Noch nicht. ${who} ${verb} weiter nach ${dir}.`, 'denkt');
    this.vectors();
  }

  private hint(): void {
    const i = this.held ?? this.list.find(x => !this.placed.has(x.id));
    if (!i) return;
    this.pick(i);
    this.misses.set(i.id, Math.max(3, this.misses.get(i.id) ?? 0));
    this.help = i;
    const c = mainCentroid(i.geoId);
    this.app.globe.flyTo(c[0], c[1], this.app.globe.view.zoom, 700);
    this.say(`Schau, hier ist ein Platz frei: ${this.names ? i.name.de : 'Da passt dein Teil'}!`, 'denkt');
    this.vectors();
  }
}

// ---------- Länderreise ----------

export class Trip extends Base {
  private path: string[] = [];
  private arrived = false;
  private w = worldOf(this.app);
  private t: { from: string; to: string; best: string[] } | null;
  private show: boolean;

  constructor(app: App, private pool: string[], j?: JourneyRef) {
    super(app, j);
    const d = stufe(app.profile.stufe).maxDifficulty;
    this.show = d <= 3;
    this.t = makeTrip(this.w, itemsOf(app, pool).map(i => i.geoId), d <= 2 ? 2 : 3, d <= 2 ? 3 : d <= 3 ? 5 : 9);
  }
  private it(g: string): PackItem { return this.app.byGeo.get(g)!; }

  begin(): void {
    if (!this.t) { this.app.endActivity(); this.app.toast('Hier gibt es gerade keine passende Strecke.'); this.app.renderHome(); return; }
    this.path = [this.t.from];
    this.shell('Länderreise', '', 'froh');
    this.app.suppressLabels = true;
    this.app.applyLayers();
    this.fly();
    this.draw();
    this.say(`Wir reisen ${von(this.it(this.t.from))} ${nach(this.it(this.t.to))} – nur über Landgrenzen. In welches Nachbarland gehen wir zuerst?`, 'froh');
  }
  private fly(): void {
    const a = mainCentroid(this.t!.from), b = mainCentroid(this.t!.to);
    const km = kmBetween(a, b);
    this.app.globe.flyTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1.3, Math.min(6, 9000 / Math.max(1200, km))) * this.app.stageScale, 1400);
  }
  private line(ids: string[], stroke: string, dash?: number[]): VecItem {
    const pts: [number, number][] = ids.map(g => this.it(g).label);
    const co: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; const dx = ((b[0] - a[0] + 540) % 360) - 180; for (let k = 0; k <= 12; k++) co.push([a[0] + dx * k / 12, a[1] + (b[1] - a[1]) * k / 12]); }
    return { geo: { type: 'LineString', coordinates: co }, stroke, width: 4, dash, glow: '#ffffff' };
  }
  private draw(): void {
    const t = this.t!, cur = this.path[this.path.length - 1];
    this.app.setHighlights([
      { ids: this.path.filter(g => g !== cur), color: '#0d7377', outline: '#0d7377', width: 2 },
      ...(this.show ? [{ ids: landNeighbors(this.w, cur).filter(g => !this.path.includes(g)), outline: '#12303b', width: 1.8, dash: true }] : []),
      { ids: [t.to], color: '#f2664b', outline: '#c23f2a', width: 3 }, { ids: [cur], color: '#ffc53d', outline: '#12303b', width: 3 }]);
    this.app.globe.setVectors(this.path.length > 1 ? [this.line(this.path, '#12303b')] : []);
    const c = this.it(cur).label;
    const named = new Set([...this.path, t.to, ...(this.show ? landNeighbors(this.w, cur) : [])]);
    named.delete(cur);
    this.app.globe.setMarkers([...this.app.smallMarkers(), ...[...named].map(g => label(this.it(g), g === t.to ? 'goal' : this.path.includes(g) ? 'been' : 'faint')),
      { id: 'me', lon: c[0], lat: c[1], className: 'walker', html: mascotSvg(this.p.companion, 'froh', this.p.outfit) }]);
    const nb = landNeighbors(this.w, cur).map(g => this.it(g));
    this.clearBody(
      h('ol', { class: 'route', 'aria-label': 'Deine Strecke' }, this.path.map((g, k) => h('li', null, h('button', { class: k === this.path.length - 1 ? 'on' : '', title: 'Hierhin zurückgehen', onclick: () => this.go(g) }, this.it(g).name.de))), h('li', { class: 'goal' }, h('span', null, this.it(t.to).name.de))),
      h('p', { class: 'muted' }, 'Tippe auf dem Globus ein Nachbarland an. Umwege sind erlaubt.'),
      this.show ? h('div', { class: 'chips nb', role: 'group', 'aria-label': `Nachbarn ${von(this.it(cur))}` }, nb.map(i => h('button', { class: 'chipbtn', onclick: () => this.go(i.geoId) }, i.name.de)))
        : h('button', { class: 'btn small', onclick: () => { this.show = true; this.draw(); } }, icon('bulb'), ' Nachbarn zeigen'));
  }
  onGlobeClick(g: string | null): void {
    if (!g) { this.say('Platsch! Das ist Wasser. Wir bleiben auf dem Land.', 'staunt'); return; }
    this.go(g);
  }
  private go(g: string): void {
    const cur = this.path[this.path.length - 1];
    const i = this.app.byGeo.get(g);
    if (!i || g === cur) return;
    if (this.arrived) return;
    this.touched = true;
    const k = this.path.indexOf(g);
    if (k >= 0) { this.path.splice(k + 1); sound('step'); this.draw(); this.say(`Gut, zurück ${nach(i)}. Welcher Weg ist besser?`, 'denkt'); return; }
    if (!landNeighbors(this.w, cur).includes(g)) {
      sound('tick');
      const c = this.it(cur);
      this.say(isFarBorder(cur, g) ? 'Stimmt, dort gibt es eine Grenze – aber sie liegt in Französisch-Guayana in Südamerika. Das wäre ein weiter Sprung!'
        : `${Nom(i)}? Da kommen wir von hier nicht direkt hin. Such ein Land, das ${acc(c)} berührt.`, 'denkt');
      return;
    }
    this.path.push(g);
    this.stampFor(i);
    sound('step');
    this.draw();
    if (g === this.t!.to) { this.arrived = true; this.p.stats.trips++; this.book(15 + (this.t!.best.length - 1) * 5); this.later(() => this.arrive(), 900); this.say(`Angekommen! ${fact(i)}`, 'froh'); return; }
    const rest = shortestPath(this.w, g, this.t!.to);
    const before = shortestPath(this.w, cur, this.t!.to);
    const f = fact(i);
    this.say([h('b', null, `${i.name.de}. `), rest && before && rest.length > before.length ? 'Hm, das Ziel ist jetzt weiter weg. Macht nichts – Umwege zeigen einem die Welt.' : f], rest && before && rest.length > before.length ? 'denkt' : 'ruhig');
  }
  private arrive(): void {
    const best = this.t!.best.length - 1, mine = this.path.length - 1;
    const from = this.it(this.t!.from), to = this.it(this.t!.to);
    const vec = mine > best ? [this.line(this.path, '#12303b'), this.line(this.t!.best, '#f2664b', [3, 9])] : [this.line(this.path, '#12303b')];
    const text = mine <= best ? `${von(from)[0].toUpperCase() + von(from).slice(1)} ${nach(to)} über ${mine} Grenzen – kürzer geht es nicht!` : `Du bist über ${mine} Grenzen gereist. Mit ${best} geht es auch: ${this.t!.best.map(g => this.it(g).name.de).join(' → ')}. Findest du beim nächsten Mal den kurzen Weg?`;
    this.finish('Angekommen!', text, () => this.app.startTrip(this.pool));
    this.app.globe.setVectors(vec);
  }
}

// ---------- Stimmt das? ----------

export class Check extends Base {
  private claims: Claim[];
  private n = 0;
  private good = 0;
  private phase: 'frage' | 'fix' | 'aufloesung' = 'frage';
  constructor(app: App, private ids: string[], count: number, j?: JourneyRef) {
    super(app, j);
    this.claims = makeClaims(worldOf(app), itemsOf(app, ids), count);
  }
  begin(): void {
    this.shell('Stimmt das?', '', 'denkt');
    const v = this.j?.chapter.view;
    if (v) this.app.globe.flyTo(v[0], v[1], v[2] * 0.85 * this.app.stageScale, 1200);
    this.ask();
  }
  private get c(): Claim { return this.claims[this.n]; }
  private ask(): void {
    const c = this.c;
    if (!c) { this.end(); return; }
    this.phase = 'frage';
    this.dots(this.n, this.claims.length);
    this.app.setHighlights([]);
    const hidden = this.app.quizHide(false, c.kind === 'hauptstadt'); // Hauptstadt-Ebene wäre die Lösung
    this.say([h('span', { class: 'claim' }, `„${c.text}“`), h('small', null, this.n === 0 ? ` Ich lerne das alles gerade erst. Hab ich recht?` : '')], 'denkt');
    this.clearBody(
      c.kind === 'flagge' && c.item.iso2 ? h('div', { class: 'qflag', html: this.app.flagSvg(c.item.iso2), role: 'img', 'aria-label': 'Flagge' }) : null,
      h('div', { class: 'yesno' },
        h('button', { class: 'btn yes', id: 'ja', onclick: () => this.answer(true) }, h('span', { class: 'mk1' }, '✓'), 'Stimmt'),
        h('button', { class: 'btn no', id: 'nein', onclick: () => this.answer(false) }, h('span', { class: 'mk1' }, '✗'), 'Stimmt nicht')),
      c.kind === 'hauptstadt' || c.kind === 'flagge' ? null : h('p', { class: 'muted' }, 'Auf dem Globus nachschauen ist erlaubt!'),
      hidden ? h('p', { class: 'muted small' }, hidden) : null);
  }
  private answer(yes: boolean): void {
    if (this.phase !== 'frage') return;
    this.touched = true;
    const c = this.c;
    if (yes === c.truth) {
      if (c.fix) {
        this.phase = 'fix';
        sound('almost');
        this.say(`Ups, da habe ich mich vertan! ${c.fix.ask}`, 'mitfuehlend');
        this.clearBody(c.kind === 'flagge' && c.item.iso2 ? h('div', { class: 'qflag', html: this.app.flagSvg(c.item.iso2), role: 'img', 'aria-label': 'Flagge' }) : null,
          h('div', { class: 'opts' }, c.fix.options.map(o => h('button', { class: 'opt', onclick: () => this.fix(o) }, h('span', null, o)))));
        (this.body.querySelector('.opt') as HTMLElement | null)?.focus({ preventScroll: true });
        return;
      }
      this.reveal(true, c.truth ? 'Hurra, ich hatte recht! ' : 'Danke, jetzt weiß ich es besser! ');
    } else this.reveal(false, c.truth ? 'Diesmal lag ich richtig. ' : 'Da haben wir uns beide geirrt. ');
  }
  private fix(o: string): void {
    if (this.phase !== 'fix') return;
    const ok = o === this.c.fix!.right;
    this.reveal(ok, ok ? 'Danke, das merke ich mir! ' : 'Knifflig! ');
  }
  private reveal(ok: boolean, lead: string): void {
    const c = this.c;
    this.phase = 'aufloesung';
    if (ok) { this.good++; this.p.stats.checks++; this.p.xp += 8; }
    if (c.dir) lernstand(this.app, c.item, c.dir, ok ? 3 : 1);
    if (ok) this.stampFor(c.item);
    sound(ok ? 'right' : 'wrong');
    this.app.setHighlights([{ ids: [c.item.geoId], color: '#ffc53d', outline: '#12303b', width: 3 }, ...(c.other && c.other !== c.item && c.kind !== 'flagge' ? [{ ids: [c.other.geoId], color: '#0d7377', outline: '#0d7377', width: 3 }] : [])]);
    this.app.globe.setMarkers([label(c.item), ...(c.kind === 'hauptstadt' ? this.app.capitalMarkers(c.item) : []), ...(c.other && c.other !== c.item && c.kind !== 'flagge' ? [label(c.other)] : [])]);
    if (c.other && c.kind !== 'flagge') {
      const a = mainCentroid(c.item.geoId), b = mainCentroid(c.other.geoId), dx = ((b[0] - a[0] + 540) % 360) - 180;
      this.app.globe.flyTo(a[0] + dx / 2, (a[1] + b[1]) / 2, Math.max(1.2, Math.min(5, 60 / Math.max(12, Math.abs(dx) + Math.abs(a[1] - b[1]) + 14))) * this.app.stageScale, 1000);
    } else this.app.flyToItem(c.item, 1000);
    this.say([h('b', null, lead), c.explain], ok ? 'froh' : 'staunt');
    this.dots(this.n + 1, this.claims.length);
    this.clearBody(h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => this.next() }, 'Weiter'));
    (this.body.querySelector('#nextBtn') as HTMLElement).focus({ preventScroll: true });
    void this.app.save();
  }
  private next(): void { if (this.phase === 'aufloesung') { this.n++; this.ask(); } }
  private end(): void {
    const me = companion(this.p).name;
    this.finish('Danke fürs Erklären!', `Du hast mir bei ${this.good} von ${this.claims.length} Behauptungen geholfen. Wer etwas erklärt, merkt es sich selbst am besten – sagt zumindest ${me}!`, () => this.app.startCheck(this.ids), { xp: 5 });
  }
  onGlobeClick(g: string | null): void {
    const i = g ? this.app.byGeo.get(g) : null;
    if (!i || this.phase === 'aufloesung') return;
    this.app.setHighlights([{ ids: [i.geoId], outline: '#12303b', width: 2.5 }]);
    this.app.globe.setMarkers([...this.app.smallMarkers(), label(i)]);
  }
  onKey(e: KeyboardEvent, typing: boolean): boolean {
    if (super.onKey(e, typing)) return true;
    if (typing) return false;
    if (this.phase === 'frage' && (e.key === '1' || e.key === 'j')) { this.answer(true); return true; }
    if (this.phase === 'frage' && (e.key === '2' || e.key === 'n')) { this.answer(false); return true; }
    if (this.phase === 'fix' && /^[1-3]$/.test(e.key)) { const o = this.c.fix!.options[+e.key - 1]; if (o) this.fix(o); return true; }
    return false;
  }
}

// ---------- Schatzsuche ----------

export class Hunt extends Base {
  private qs: Quest[];
  private n = 0;
  private tries = 0;
  private found: PackItem[] = [];
  private wait = false;
  /** von uns auf die flache Karte gewechselt → beim Beenden zurück zum Globus */
  private madeFlat = false;
  constructor(app: App, count = 6) { super(app); this.qs = quests(worldOf(app)).slice(0, count); }
  begin(): void {
    this.shell('Schatzsuche', '', 'froh');
    // Gesucht wird auf der ganzen Welt: flach ist alles auf einmal zu sehen, ohne Drehen
    if (this.p.settings.mapForSearch && !this.app.globe.isFlat) { this.app.toggleFlat(); this.madeFlat = true; }
    if (this.app.globe.isFlat) this.app.globe.flyTo(10, 15, 1.15 * this.app.stageScale, 900);
    else this.app.globe.flyTo(this.app.globe.view.lon, 20, 1.05 * this.app.stageScale, 900);
    this.ask();
  }
  private ask(): void {
    const q = this.qs[this.n];
    if (!q) { this.finish('Schatztruhe voll!', this.found.length ? ['Deine Fundstücke: ', h('b', null, [...new Set(this.found)].map(i => i.name.de).join(', ')), '. Bei fast jedem Auftrag gab es viele richtige Länder – beim nächsten Mal findest du andere.'] : 'Heute habe ich dir die Schätze gezeigt. Beim nächsten Mal findest du bestimmt selbst welche!', () => this.app.startHunt(), { xp: 10 }); return; }
    this.wait = false;
    this.tries = 0;
    this.dots(this.n, this.qs.length);
    this.app.setHighlights([]);
    // Anfangsbuchstabe des Landes: Namen wären die Lösung; der Hauptstadt: die Hauptstadt-Ebene
    const hidden = this.app.quizHide(q.id === 'name', q.id === 'hauptstadt', 'Aufgabe');
    this.app.userGraticule(q.id === 'aequator' || q.id === 'polarkreis');
    this.say([h('span', { class: 'claim' }, q.text)], 'denkt');
    this.clearBody(h('p', { class: 'muted' }, 'Dreh den Globus und tippe ein Land an. Raten ist erlaubt – jedes Land verrät dir etwas.'),
      hidden ? h('p', { class: 'muted small' }, hidden) : null,
      this.madeFlat && this.n === 0 ? h('p', { class: 'muted small' }, 'Für die Suche ist die Karte flach – so siehst du die ganze Welt auf einmal. Zurück zum Globus: Knopf oben oder Taste M.') : null,
      h('ul', { class: 'log', 'aria-live': 'polite' }),
      h('button', { class: 'btn small', onclick: () => this.showOne() }, icon('bulb'), ' Zeig mir eins'));
  }
  protected cleanup(): void {
    this.app.userGraticule(false);
    if (this.madeFlat && this.app.globe.isFlat) this.app.toggleFlat(); // selbst zurückgewechselt → nichts tun
  }
  onGlobeClick(g: string | null): void {
    if (this.wait) return;
    const i = g ? this.app.byGeo.get(g) : null;
    if (!i) { if (!g) this.say('Nur Wasser weit und breit. Such dir ein Land aus!', 'staunt'); return; }
    this.touched = true;
    this.tries++;
    const q = this.qs[this.n], ok = q.ok(i);
    if (ok) { this.hit(i, true); return; }
    sound('tick');
    this.app.setHighlights([{ ids: [i.geoId], outline: '#12303b', width: 2.5 }]);
    this.app.globe.setMarkers([...this.app.smallMarkers(), label(i)]);
    this.body.querySelector('.log')?.prepend(h('li', null, q.why(i)));
    if (this.tries === 3) this.say([h('span', { class: 'claim' }, q.text), h('small', null, ' Du sammelst gerade Hinweise. Was haben die Länder gemeinsam, die nicht passen?')], 'denkt');
  }
  private hit(i: PackItem, own: boolean): void {
    const q = this.qs[this.n];
    this.wait = true;
    if (own) { this.found.push(i); this.p.stats.quests++; this.p.xp += 10; this.stampFor(i); }
    sound(own ? 'right' : 'almost');
    this.app.setHighlights([{ ids: [i.geoId], color: '#ffc53d', outline: '#12303b', width: 3.5 }]);
    this.app.globe.setMarkers([label(i)]);
    this.app.flyToItem(i, 900);
    const more = this.app.pack.items.filter(x => x !== i && x.status === 'un' && x.difficulty <= 3 && q.ok(x));
    this.say([h('b', null, own ? 'Schatz gefunden! ' : 'Zum Beispiel hier: '), q.why(i)], own ? 'froh' : 'ruhig');
    this.dots(this.n + 1, this.qs.length);
    this.clearBody(
      more.length ? h('p', { class: 'muted' }, `Auch richtig wären zum Beispiel: ${shuffled(more).slice(0, 4).map(x => x.name.de).join(', ')}.`) : null,
      h('button', { class: 'btn primary big wide', id: 'nextBtn', onclick: () => { this.n++; this.ask(); } }, 'Weiter'));
    (this.body.querySelector('#nextBtn') as HTMLElement).focus({ preventScroll: true });
    void this.app.save();
  }
  private showOne(): void {
    const q = this.qs[this.n];
    const l = this.app.pack.items.filter(i => i.status === 'un' && i.difficulty <= 3 && q.ok(i));
    if (l.length) this.hit(l[Math.floor(Math.random() * l.length)], false);
  }
}
