// Eine laufende Runde: Fragen anzeigen, Antworten prüfen, Rückmeldung mit Wissen, Auswertung.
// Varianten: normale Runde, Tageschallenge, Einstufungstest, Duell (zwei Profile abwechselnd),
// Detektiv (Hinweise nacheinander) und Flugreise (Großkreis-Route mit Flugzeug).
import type { App, PlayConfig } from './app';
import { Session, distancePoints, distanceVerdict, temperature, MODES, type ModeId } from '../game/session';
import { acceptedAnswers, distractors, primaryAnswer, questionText, where, DIR_LABEL, pickCards } from '../game/cards';
import { checkAnswer } from '../game/answer';
import { review, verdictToGrade } from '../game/leitner';
import { stufe, xpFor, levelFromXp, suggestStufe, STUFEN, type StufeDef } from '../game/stufen';
import { completeStation, markDay, stamp } from '../game/journey';
import { cheer, mascotSvg, says } from './mascot';
import { journeyButtons, stampRow } from './activity';
import { saveProfile, touchStreak, dayKey } from '../game/profiles';
import { Placement, detectiveHints, awardBadges, type BadgeDef } from '../game/extras';
import { areaKm2, bboxDegrees, centroidOf, distanceToCountryKm, flightRoute, hasCoast, kmBetween, neighbors, neighborsSorted } from '../globe/geo';
import type { PointMarker } from '../globe/renderer';
import type { Card, Grade, PackItem, Profile, Verdict } from '../game/types';
import { acc, zu } from '../game/grammar';
import { REGIONS, REGION_NAME } from './regions';
import { clear, fmtInt, fmtPop, h, icon } from './dom';
import { play as sound } from './sound';
import { speak, stopSpeaking, canSpeak } from './speech';

type Phase = 'ask' | 'flipped' | 'feedback';

export class Play {
  private app: App;
  private cfg: PlayConfig;
  private s: Session;
  private phase: Phase = 'ask';
  private body!: HTMLElement;
  private options: { item: PackItem; btn: HTMLButtonElement }[] = [];
  private timer = 0;
  private tries: { lon: number; lat: number; km: number }[] = [];
  private players: Profile[];
  private owner: number[] = [];          // Duell: Spielerindex je Karte
  private scores: number[];
  private xpBefore: number[];
  private placement: Placement | null = null;
  private hints: string[] = [];
  private hintsShown = 0;
  private flight: { from: PackItem; to: PackItem; pts: [number, number][]; crossed: Set<string> } | null = null;
  private flying = false;
  private badgesEarned: { p: Profile; b: BadgeDef }[] = [];
  private planeTimer = 0;
  private newStamps: PackItem[] = [];
  /** Tag beim Start (Tageschallenge um Mitternacht) */
  private day = dayKey();

  constructor(app: App, cfg: PlayConfig, cards: Card[]) {
    this.app = app;
    this.cfg = cfg;
    this.players = cfg.special === 'duel' && cfg.players?.length === 2
      ? cfg.players.map(id => app.profiles.find(p => p.id === id)!).filter(Boolean)
      : [app.profile];
    if (cfg.special === 'duel') {
      // Jeder bekommt Fragen passend zur eigenen Stufe, abwechselnd
      const per = Math.max(3, Math.round(cfg.count / 2));
      const taken = new Set<string>();
      const lists = this.players.map(p => {
        const l = pickCards(app.cards.filter(c => !taken.has(c.item.id)), { ...app.filterFor(cfg), maxDifficulty: stufe(p.stufe).maxDifficulty }, p.progress, per, 'zufall');
        l.forEach(c => taken.add(c.item.id));
        return l;
      });
      const even = Math.min(...lists.map(l => l.length));
      lists.forEach(l => l.splice(even));
      cards = [];
      for (let i = 0; i < even; i++) for (let k = 0; k < this.players.length; k++) { cards.push(lists[k][i]); this.owner.push(k); }
    }
    if (cfg.special === 'placement') {
      this.placement = new Placement(15);
      const first = this.placement.next(app.cards);
      cards = first ? [first] : [];
    }
    if (cfg.mode === 'flug') cards = this.makeFlights(cfg.count);
    this.s = new Session(cfg.mode, cards);
    this.s.noRetry = !!cfg.special || cfg.mode === 'flug';
    this.scores = this.players.map(() => 0);
    this.xpBefore = this.players.map(p => p.xp);
  }

  /** aktueller Spieler (im Duell abwechselnd) */
  private get pi(): number { return this.cfg.special === 'duel' ? (this.owner[this.s.index] ?? 0) : 0; }
  private get p(): Profile { return this.players[this.pi]; }
  private get st(): StufeDef { return stufe(this.p.stufe); }
  private get card(): Card { return this.s.current!; }

  /** UI-Modus je Karte (Einstufungstest mischt Auswahl und „Wo liegt …?“) */
  private uiMode(c: Card = this.card): ModeId {
    if (this.cfg.special === 'placement') return c.dir === 'loc' ? 'wo' : 'auswahl';
    if (this.cfg.special === 'daily') return 'auswahl';
    if (this.s.mode === 'auswahl' && c.dir === 'loc') return 'wo';
    return this.s.mode;
  }

  begin(): void {
    if (!this.s.current) {
      this.app.play = null;
      this.app.toast(this.cfg.mode === 'flug' ? 'Keine passende Flugroute gefunden – bitte Regionen erweitern.' : 'Keine passenden Karten – Filter erweitern.');
      this.app.renderHome();
      return;
    }
    this.app.suppressLabels = true;
    this.app.applyLayers();
    document.getElementById('layers')!.hidden = true;
    if (this.cfg.special === 'daily') {
      // sofort vormerken: Neu laden oder Abbrechen erlaubt keinen zweiten Versuch
      this.p.daily[this.day] = { score: 0, total: this.s.total, t: Date.now() };
      void saveProfile(this.p);
    }
    this.ask();
  }

  // ---------- Flugreisen ----------

  private makeFlights(n: number): Card[] {
    const pool = this.app.pack.items.filter(i => i.capitals.length && i.status === 'un' && i.difficulty <= Math.max(3, stufe(this.app.profile.stufe).maxDifficulty));
    const inRegion = (i: PackItem) => this.cfg.regions.includes('welt') || i.regions.some(r => this.cfg.regions.includes(r));
    const out: Card[] = [];
    this.flightPlan = [];
    for (let tries = 0; out.length < n && tries < 400; tries++) {
      const a = pool[Math.floor(Math.random() * pool.length)], b = pool[Math.floor(Math.random() * pool.length)];
      if (a === b || !(inRegion(a) || inRegion(b))) continue;
      const A: [number, number] = [a.capitals[0].lon, a.capitals[0].lat], B: [number, number] = [b.capitals[0].lon, b.capitals[0].lat];
      const km = kmBetween(A, B);
      if (km < 1500 || km > 12000) continue;
      const r = flightRoute(A, B);
      const mid = r.crossed.filter(g => g !== a.geoId && g !== b.geoId).map(g => this.app.byGeo.get(g)).filter((x): x is PackItem => !!x && x.status === 'un');
      if (!mid.length) continue;
      const easy = mid.filter(x => x.difficulty <= stufe(this.app.profile.stufe).maxDifficulty + 1);
      const pickFrom = easy.length ? easy : mid;
      const target = pickFrom[Math.floor(Math.random() * pickFrom.length)];
      const card = this.app.cards.find(c => c.item === target && c.dir === 'name')!;
      out.push({ ...card, id: `flug:${a.id}-${b.id}-${target.id}` });
      this.flightPlan.push({ from: a, to: b, pts: r.points, crossed: new Set(r.crossed) });
    }
    return out;
  }
  private flightPlan: { from: PackItem; to: PackItem; pts: [number, number][]; crossed: Set<string> }[] = [];

  // ---------- Frage ----------

  private ask(): void {
    clearInterval(this.timer);
    clearTimeout(this.planeTimer);
    stopSpeaking();
    if (this.s.done) { this.finish(); return; }
    this.phase = 'ask';
    this.tries = [];
    const c = this.card;
    const item = c.item;
    const ui = this.uiMode();
    const pos = this.s.position;
    const title = this.cfg.special === 'daily' ? 'Tageschallenge' : this.cfg.special === 'placement' ? 'Einstufungstest' : this.cfg.special === 'duel' ? 'Duell' : this.cfg.journey ? this.cfg.journey.chapter.name : MODES.find(m => m.id === this.s.mode)!.name;

    // Globus vorbereiten
    const markers: PointMarker[] = this.app.smallMarkers();
    this.app.globe.flyPlane(null);
    if (this.s.mode === 'flug') {
      this.flight = this.flightPlan[this.s.index] ?? null;
      this.app.setHighlights(this.flight ? [{ ids: [this.flight.from.geoId, this.flight.to.geoId], outline: '#12303b', width: 3 }, { ids: [], geo: { type: 'LineString', coordinates: this.flight.pts }, outline: '#12303b', width: 3, dash: true }] : []);
    } else if (c.dir === 'name' && this.s.mode !== 'detektiv') {
      this.app.setHighlights([{ ids: [item.geoId], color: '#ffc53d', outline: '#12303b' }]);
      this.app.flyToItem(item);
    } else {
      this.app.setHighlights([]);
      if (c.dir === 'c2k' || c.dir === 'c2f') this.app.flyToItem(item);
      else if (c.dir === 'loc' && !this.cfg.special && this.cfg.regions.length === 1 && this.cfg.regions[0] !== 'welt') {
        const r = REGIONS.find(x => x.id === this.cfg.regions[0])!;
        this.app.globe.flyTo(r.lon, r.lat, r.zoom, 900);
      } else if (this.s.mode === 'detektiv') {
        this.app.globe.flyTo(10, 20, 1, 900); // neutrale Ansicht – nichts verraten
      } else if (c.dir === 'loc' && this.app.globe.view.zoom > 2.5) {
        const v = this.app.globe.view;
        this.app.globe.flyTo(v.lon, v.lat, 1.2, 900);
      }
    }
    this.app.globe.setMarkers(markers);

    const duel = this.cfg.special === 'duel';
    const head = h('div', { class: 'qhead' },
      h('button', { class: 'btn ghost icon-only', 'aria-label': 'Runde beenden', title: 'Runde beenden (Esc)', onclick: () => void this.quit() }, icon('close')),
      h('div', { class: 'qprog' }, h('small', null, `${title} · Frage ${pos.n} von ${pos.of}`),
        h('span', { class: 'bar' }, h('i', { style: `width:${Math.round((pos.n - 1) / pos.of * 100)}%` }))),
      duel ? null : h('span', { class: 'qxp', title: 'XP in dieser Runde' }, `+${this.s.summary().xp} XP`));
    const duelBar = duel ? h('div', { class: 'duelbar' }, this.players.map((p, i) =>
      h('span', { class: 'duelp' + (i === this.pi ? ' on' : '') }, h('span', { class: 'avatar', style: `background:${p.color}` }, p.name[0].toUpperCase()), h('b', null, p.name), h('span', { class: 'pts' }, String(this.scores[i]))))) : null;
    const flag = (c.dir === 'f2c' && item.iso2) ? h('div', { class: 'qflag', html: this.app.flagSvg(item.iso2), role: 'img', 'aria-label': 'Flagge' }) : null;
    const q = h('div', { class: 'question', id: 'q' },
      duel ? h('p', { class: 'turn' }, `${this.p.name} ist dran!`) : null,
      h('small', { class: 'muted' }, this.s.mode === 'flug' ? 'Flugreise' : this.s.mode === 'detektiv' ? 'Wer bin ich?' : DIR_LABEL[c.dir], ' · ', h('span', { 'aria-label': `Schwierigkeit ${Math.round(c.item.difficulty)} von 5` }, '★'.repeat(Math.round(c.item.difficulty)))),
      h('div', { class: 'qrow' }, h('span', { class: 'who', html: mascotSvg(this.p.companion, 'denkt', this.p.outfit) }), h('p', { class: 'qtext', tabindex: '-1', id: 'qtext' }, this.qText(c)),
        canSpeak() ? h('button', { class: 'btn ghost icon-only', title: 'Vorlesen', 'aria-label': 'Frage vorlesen', onclick: () => speak(this.qText(c)) }, icon('speaker')) : null),
      flag);
    this.body = h('div', { class: 'qbody' });
    const live = h('div', { class: 'feedback', id: 'fb', 'aria-live': 'polite' });
    this.app.showPanel(duelBar, head, q, this.body, live);
    if (this.p.settings.speak) setTimeout(() => speak(this.qText(c)), 250);

    const where = ui === 'wo' || ui === 'heisskalt';
    this.app.globe.setCrosshair(where);
    this.app.globe.allowDblZoom = !where;
    if (ui === 'karten') this.askFlash();
    else if (ui === 'auswahl') this.askChoice();
    else if (ui === 'tippen') this.askType();
    else if (ui === 'detektiv') this.askDetective();
    else if (ui === 'flug') this.askFlight();
    else this.askWhere();
    if (where) {
      setTimeout(() => (this.app.globe.el.querySelector('.globe-canvas') as HTMLElement | null)?.focus({ preventScroll: true }), 30);
      this.announce(this.qText(c));
    } else if (ui !== 'tippen') setTimeout(() => document.getElementById('qtext')?.focus(), 30);
    this.startTimer();
  }

  private qText(c: Card): string {
    const ui = this.uiMode(c);
    if (ui === 'heisskalt') return `Finde ${acc(c.item)}!`;
    if (ui === 'detektiv') return 'Welches Land bin ich?';
    if (ui === 'flug' && this.flight) return `Du fliegst von ${this.flight.from.capitals[0].name.de} (${this.flight.from.name.de}) nach ${this.flight.to.capitals[0].name.de} (${this.flight.to.name.de}). Über welches dieser Länder fliegst du?`;
    if (ui === 'karten' && c.dir === 'loc') return `${where(c.item)} Stell es dir vor – dann umdrehen.`;
    if (ui === 'wo') return where(c.item);
    return questionText(c);
  }

  private startTimer(): void {
    const ui = this.uiMode();
    if (this.cfg.special === 'placement' || !this.st.timer || !this.p.settings.timer || ui === 'karten' || ui === 'heisskalt' || ui === 'detektiv' || ui === 'flug') return;
    const bar = h('div', { class: 'timer', role: 'timer', 'aria-label': `Zeitlimit ${this.st.timer} Sekunden` }, h('i'));
    this.body.prepend(bar);
    const t0 = Date.now(), ms = this.st.timer * 1000 * (ui === 'tippen' ? 1.5 : 1);
    this.timer = window.setInterval(() => {
      const left = 1 - (Date.now() - t0) / ms;
      (bar.firstChild as HTMLElement).style.width = Math.max(0, left * 100) + '%';
      if (left <= 0) { clearInterval(this.timer); if (this.phase === 'ask') this.resolve('wrong', '(Zeit abgelaufen)'); }
    }, 100);
  }

  // Karteikarten
  private askFlash(): void {
    this.body.append(h('button', { class: 'btn primary wide big', onclick: () => this.flip() }, 'Umdrehen ', h('kbd', null, 'Leertaste')));
  }

  private flip(): void {
    if (this.phase !== 'ask') return;
    this.phase = 'flipped';
    const c = this.card;
    this.revealOnGlobe(null);
    clear(this.body);
    const ans = c.dir === 'c2f' && c.item.iso2 ? h('div', { class: 'qflag', html: this.app.flagSvg(c.item.iso2) }) : h('p', { class: 'big' }, c.dir === 'loc' ? `${c.item.name.de} – siehe Globus` : primaryAnswer(c));
    this.body.append(
      h('div', { class: 'answer' }, h('small', { class: 'muted' }, 'Antwort'), ans),
      this.factBox(c.item),
      h('p', { class: 'muted small' }, 'Wie gut wusstest du es?'),
      h('div', { class: 'grade' },
        h('button', { class: 'btn good', onclick: () => this.grade(3) }, 'Wusste ich ', h('kbd', null, '1')),
        h('button', { class: 'btn mid', onclick: () => this.grade(2) }, 'Fast ', h('kbd', null, '2')),
        h('button', { class: 'btn bad', onclick: () => this.grade(1) }, 'Nicht gewusst ', h('kbd', null, '3'))));
    (this.body.querySelector('.grade .btn') as HTMLElement | null)?.focus();
    this.announce(`Antwort: ${c.dir === 'loc' ? c.item.name.de : primaryAnswer(c)}`);
  }

  private announce(text: string): void {
    const sr = document.getElementById('sr');
    if (!sr) return;
    sr.textContent = '';
    setTimeout(() => (sr.textContent = text), 50);
  }

  private grade(g: Grade): void {
    if (this.phase !== 'flipped') return;
    const v: Verdict = g >= 3 ? 'correct' : g === 2 ? 'almost' : 'wrong';
    this.apply(v, v === 'correct' ? 'gewusst' : v === 'almost' ? 'fast' : 'nicht gewusst', g);
    sound(v === 'correct' ? 'right' : v === 'almost' ? 'almost' : 'wrong');
    this.s.next();
    this.ask();
  }

  // Multiple Choice (auch Flaggen)
  private choiceList(n: number, exclude?: (i: PackItem) => boolean): PackItem[] {
    const c = this.card;
    const items = this.app.pack.items.filter(i => (this.p.settings.includeSpecial || i.status === 'un') && (!exclude || !exclude(i)) && (c.dir !== 'c2f' && c.dir !== 'f2c' || !!i.iso2));
    const others = distractors(c.item, items, neighbors(), n - 1, this.st.maxDifficulty);
    return [c.item, ...others].sort(() => Math.random() - 0.5);
  }

  private askChoice(list = this.choiceList(this.st.mcOptions)): void {
    const c = this.card;
    const flags = c.dir === 'c2f';
    const label = (i: PackItem): Node => flags && i.iso2 ? h('span', { class: 'optflag', html: this.app.flagSvg(i.iso2), role: 'img', 'aria-label': 'Flagge' }) : h('span', null, c.dir === 'c2k' ? i.capitals.map(k => k.name.de).join(' / ') : i.name.de);
    this.options = list.map((it, n) => {
      const btn = h('button', { class: 'opt' + (flags ? ' flagopt' : ''), onclick: () => this.choose(it) }, h('kbd', null, String(n + 1)), label(it));
      return { item: it, btn };
    });
    this.body.append(h('div', { class: 'opts' + (this.options.length > 4 || flags ? ' two' : ''), role: 'group', 'aria-labelledby': 'qtext' }, this.options.map(o => o.btn)));
  }

  private choose(it: PackItem): void {
    if (this.phase !== 'ask' || this.flying) return;
    const c = this.card;
    const right = it.id === c.item.id || (this.s.mode === 'flug' && !!this.flight?.crossed.has(it.geoId));
    for (const o of this.options) {
      o.btn.disabled = true;
      if (o.item.id === c.item.id || (right && o.item.id === it.id)) { o.btn.classList.add('right'); o.btn.append(h('span', { class: 'mark', 'aria-label': 'richtig' }, '✓')); }
      else if (o.item.id === it.id) { o.btn.classList.add('wrong'); o.btn.append(h('span', { class: 'mark', 'aria-label': 'falsch' }, '✗')); }
    }
    if (this.s.mode === 'detektiv') {
      const used = this.hintsShown;
      const v: Verdict = right ? (used <= 3 ? 'correct' : 'almost') : 'wrong';
      this.resolve(v, it.name.de, right ? undefined : it, undefined, undefined, { points: right ? Math.max(20, 100 - (used - 1) * 15) : 0 });
      return;
    }
    this.resolve(right ? 'correct' : 'wrong', c.dir === 'c2k' ? it.capitals.map(k => k.name.de).join(' / ') : it.name.de, right ? undefined : it);
  }

  // Eintippen
  private askType(): void {
    const c = this.card;
    const inp = h('input', { class: 'inp big', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': 'Deine Antwort', placeholder: c.dir === 'c2k' ? 'Hauptstadt …' : 'Land …' }) as HTMLInputElement;
    const submit = () => {
      if (this.phase !== 'ask') return;
      if (!inp.value.trim()) { inp.focus(); return; }
      inp.disabled = true;
      const other = this.app.exactOther(inp.value, c);
      if (other) { this.resolve('wrong', inp.value.trim(), other); return; }
      const r = checkAnswer(inp.value, acceptedAnswers(c), this.p.stufe, c.dir === 'c2k' ? c.item.hints : undefined);
      this.resolve(r.verdict, inp.value.trim(), undefined, r.hint, r.matched);
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); } });
    const row = h('div', { class: 'btnrow' },
      h('button', { class: 'btn primary', onclick: submit }, 'Prüfen ', h('kbd', null, 'Enter')),
      this.st.hints ? h('button', { class: 'btn ghost', onclick: (e: Event) => {
        const a = c.dir === 'c2k' ? c.item.capitals[0].name.de : primaryAnswer(c);
        const pre = c.dir === 'c2k' && c.item.capitals.length > 1 ? 'Eine davon beginnt' : 'Beginnt';
        (e.currentTarget as HTMLButtonElement).replaceWith(h('span', { class: 'hint' }, `${pre} mit „${a[0]}“, ${a.replace(/[^\p{L}]/gu, '').length} Buchstaben`));
        inp.focus();
      } }, icon('bulb'), ' Tipp') : null,
      h('button', { class: 'btn ghost', onclick: () => this.phase === 'ask' && this.resolve('wrong', '(weiß ich nicht)') }, 'Weiß ich nicht'));
    this.body.append(inp, row);
    setTimeout(() => inp.focus(), 30);
  }

  // Detektiv: Hinweise nacheinander, Antwort per Auswahl
  private askDetective(): void {
    const it = this.card.item;
    this.hints = detectiveHints(it, { neighbors: neighbors().get(it.geoId) ?? [], coast: hasCoast(it.geoId), centroid: centroidOf(it.geoId) ?? [it.label[0], it.label[1]], areaKm2: areaKm2(it.geoId) }, g => this.app.byGeo.get(g)?.name.de);
    this.hintsShown = 0;
    const list = h('ol', { class: 'hints', 'aria-live': 'polite' });
    const more = h('button', { class: 'btn', onclick: () => reveal() }, icon('search'), ' Nächster Hinweis');
    const reveal = () => {
      if (this.hintsShown >= this.hints.length || this.phase !== 'ask') return;
      const t = this.hints[this.hintsShown++];
      list.append(h('li', null, t));
      if (this.p.settings.speak) speak(t);
      more.textContent = this.hintsShown >= this.hints.length ? 'Keine Hinweise mehr' : `Nächster Hinweis (${this.hints.length - this.hintsShown} übrig)`;
      (more as HTMLButtonElement).disabled = this.hintsShown >= this.hints.length;
      pts.textContent = `Punkte bei richtiger Antwort: ${Math.max(20, 100 - (this.hintsShown - 1) * 15)}`;
    };
    const pts = h('p', { class: 'muted small' });
    this.body.append(list, h('div', { class: 'btnrow' }, more), pts);
    reveal();
    this.askChoice(this.choiceList(Math.max(4, this.st.mcOptions)));
  }

  // Flugreise: Flugzeug fliegt, dann Auswahl
  private askFlight(): void {
    const f = this.flight;
    if (!f) return;
    // keine Ablenker, die überflogen werden oder direkt an der Route liegen
    const near = new Set<string>(f.crossed);
    for (const g of f.crossed) for (const n of neighbors().get(g) ?? []) near.add(n);
    const crossedOthers = (i: PackItem) => i.id !== this.card.item.id && near.has(i.geoId);
    const list = this.choiceList(Math.max(4, this.st.mcOptions), crossedOthers);
    const status = h('p', { class: 'muted' }, icon('plane'), ' Das Flugzeug startet …');
    this.body.append(status);
    this.askChoice(list);
    this.flying = true;
    this.options.forEach(o => (o.btn.disabled = true));
    const mid = f.pts[Math.floor(f.pts.length / 2)];
    const km = kmBetween(f.pts[0], f.pts[f.pts.length - 1]);
    this.app.globe.flyTo(mid[0], mid[1], Math.max(1, Math.min(3.2, 5200 / km)), 900);
    this.planeTimer = window.setTimeout(() => {
      if (this.app.play !== this) return;
      this.app.globe.flyPlane(f.pts, 5200, () => {
        if (this.app.play !== this) return;
        this.flying = false;
        status.textContent = `Gelandet in ${f.to.capitals[0].name.de}! Rund ${fmtInt(Math.round(km / 100) * 100)} km Luftlinie.`;
        this.options.forEach(o => (o.btn.disabled = false));
        this.options[0]?.btn.focus({ preventScroll: true });
      });
    }, 950);
  }

  // Wo liegt …? / Heiß & Kalt
  private askWhere(): void {
    const c = this.card;
    const hot = this.uiMode() === 'heisskalt';
    this.body.append(...[
      h('p', { class: 'muted' }, icon('pin'), hot
        ? ` Tippe oder klicke auf den Globus. Du hast ${this.st.hotColdTries} Versuche – ich sage dir, ob es wärmer oder kälter wird.`
        : ' Tippe oder klicke auf den Globus. Je näher, desto mehr Punkte.'),
      h('p', { class: 'muted small' }, 'Mit der Tastatur: Globus anwählen (Tab), mit den Pfeiltasten drehen, mit + und − zoomen, mit Enter die Mitte (Fadenkreuz) wählen.'),
      hot ? h('div', { class: 'tries', id: 'tries', 'aria-live': 'polite' }) : null,
      this.st.hints && this.cfg.special !== 'placement' ? h('button', { class: 'btn ghost', onclick: (e: Event) => {
        const r = REGIONS.find(x => x.id === c.item.regions.find(rr => rr !== 'arktis' && rr !== 'nahost') || x.id === c.item.regions[0]);
        if (r) this.app.globe.flyTo(r.lon, r.lat, r.zoom, 900);
        (e.currentTarget as HTMLButtonElement).replaceWith(h('span', { class: 'hint' }, `Tipp: ${c.item.regions.map(x => REGION_NAME[x]).join(', ')}`));
      } }, icon('bulb'), ' Tipp') : null,
      h('button', { class: 'btn ghost', onclick: () => this.phase === 'ask' && this.resolve('wrong', '(aufgegeben)') }, this.cfg.special === 'placement' ? 'Weiß ich nicht' : 'Zeig es mir')].filter(x => !!x) as HTMLElement[]);
  }

  onGlobeClick(geoId: string | null, lon: number, lat: number): void {
    const ui = this.uiMode();
    if (this.phase !== 'ask' || (ui !== 'wo' && ui !== 'heisskalt')) return;
    const c = this.card;
    let km = geoId === c.item.geoId ? 0 : distanceToCountryKm(lon, lat, c.item.geoId);
    if (km > 0 && bboxDegrees(c.item.geoId) < 1.6 && km < 40) km = 0;
    if (ui === 'wo') {
      const pts = distancePoints(km, this.st.kmZero);
      const v = distanceVerdict(km, this.st.kmZero);
      const picked = geoId ? this.app.byGeo.get(geoId) : undefined;
      this.app.globe.setMarkers([...this.app.smallMarkers(), { id: 'click', lon, lat, className: 'pin ' + (v === 'correct' ? 'ok' : 'no') }]);
      this.resolve(v, picked ? picked.name.de : 'Meer', picked && picked.id !== c.item.id ? picked : undefined, undefined, undefined, { km, points: pts });
      return;
    }
    const prev = this.tries[this.tries.length - 1];
    this.tries.push({ lon, lat, km });
    const t = temperature(km);
    const trend = !prev || km === 0 ? '' : km < prev.km - 50 ? ' – wärmer!' : km > prev.km + 50 ? ' – kälter!' : ' – gleich warm';
    const markers: PointMarker[] = [...this.app.smallMarkers(), ...this.tries.map((tr, i) => ({ id: 'hc' + i, lon: tr.lon, lat: tr.lat, className: 'heat ' + temperature(tr.km).cls }))];
    this.app.globe.setMarkers(markers);
    const kidMode = this.p.stufe === 'entdecker';
    document.getElementById('tries')?.append(h('span', { class: 'try ' + t.cls }, t.label + trend + (km > 0 && !kidMode ? ` (≈ ${fmtInt(Math.round(km / 50) * 50)} km)` : '')));
    if (this.p.settings.speak) speak(t.label + trend);
    sound(km === 0 ? 'right' : 'tick');
    const max = this.st.hotColdTries;
    if (km === 0) {
      const n = this.tries.length;
      this.resolve(n <= Math.ceil(max / 2) ? 'correct' : 'almost', `nach ${n} ${n === 1 ? 'Versuch' : 'Versuchen'}`);
    } else if (this.tries.length >= max) {
      this.resolve('wrong', 'nicht gefunden');
    }
  }

  // ---------- Auflösung ----------

  private apply(v: Verdict, answer: string, grade?: Grade, extra: { km?: number; points?: number } = {}): number {
    const c = this.card;
    const p = this.p;
    // Lernkurve: nicht bei Wiederholung, Einstufung (wird am Ende gesammelt angewandt) und Flugreise
    if (!this.s.isRetry && this.cfg.special !== 'placement' && this.s.mode !== 'flug') {
      const g = grade ?? (this.s.mode === 'detektiv' && v === 'almost' ? 2 : verdictToGrade(v));
      p.progress[c.id] = review(p.progress[c.id], g);
    }
    const xpMode = (this.uiMode() === 'karten' || this.uiMode() === 'auswahl' || this.uiMode() === 'tippen' || this.uiMode() === 'wo' || this.uiMode() === 'heisskalt' || this.uiMode() === 'detektiv' || this.uiMode() === 'flug') ? this.uiMode() as 'auswahl' : 'auswahl';
    let xp = xpFor(v, c.item.difficulty, xpMode);
    if (extra.points !== undefined) xp = Math.round(xp * (0.4 + extra.points / 160));
    if (this.s.isRetry) xp = Math.round(xp / 2);
    p.xp += xp;
    p.stats.answers++;
    if (v === 'correct') p.stats.correct++;
    if (v === 'correct' && this.s.mode !== 'flug' && stamp(p, c.item.id)) this.newStamps.push(c.item);
    if (v !== 'wrong' && this.s.mode === 'detektiv') p.stats.detective++;
    if (v === 'correct' && this.s.mode === 'flug') p.stats.flights++;
    this.scores[this.pi] += v === 'correct' ? 2 : v === 'almost' ? 1 : 0;
    if (this.cfg.special === 'daily' && v === 'correct') p.daily[this.day].score++;
    this.s.record(v, answer, xp, extra);
    if (this.placement) {
      this.placement.answer(c.item.difficulty, v === 'correct');
      if (!this.placement.done) { const nx = this.placement.next(this.app.cards); if (nx) this.s.push(nx); }
    }
    void saveProfile(p).catch(() => this.app.toast('Speichern fehlgeschlagen – bitte Fortschritt exportieren.'));
    this.app.updateChip();
    return xp;
  }

  private resolve(v: Verdict, answer: string, wrongItem?: PackItem, hint?: string, matched?: string, extra: { km?: number; points?: number } = {}): void {
    if (this.phase !== 'ask') return;
    clearInterval(this.timer);
    this.phase = 'feedback';
    const c = this.card;
    const xp = this.apply(v, answer, undefined, extra);
    sound(v === 'correct' ? 'right' : v === 'almost' ? 'almost' : 'wrong');
    if (this.s.mode !== 'flug') this.revealOnGlobe(v === 'correct' ? null : wrongItem ?? null, extra.km !== undefined);
    else this.revealFlight(wrongItem ?? null, v === 'correct');

    this.app.globe.setCrosshair(false);
    const title = v === 'correct' ? cheer.right() : v === 'almost' ? cheer.almost() : cheer.wrong();
    const fb = document.getElementById('fb')!;
    clear(fb);
    fb.className = 'feedback ' + v;
    const lines: (Node | string | null)[] = [];
    const placement = this.cfg.special === 'placement';
    if (extra.km !== undefined && this.s.mode !== 'detektiv') lines.push(h('p', null, extra.km === 0 ? 'Volltreffer!' : `${fmtInt(extra.km)} km daneben`, ` · ${extra.points} Punkte`));
    if (this.s.mode === 'detektiv' && v !== 'wrong') lines.push(h('p', null, `Mit ${this.hintsShown} ${this.hintsShown === 1 ? 'Hinweis' : 'Hinweisen'} erraten – ${extra.points} Punkte!`));
    if (v === 'almost' && matched) lines.push(h('p', null, 'Richtig geschrieben: ', h('b', null, matched)));
    if (this.s.mode === 'flug' && this.flight) {
      const names = [...this.flight.crossed].map(g => this.app.byGeo.get(g)?.name.de).filter(Boolean);
      lines.push(h('p', null, 'Die Route führt über: ', h('b', null, names.join(' → '))));
    } else if (v !== 'correct' || c.dir === 'c2k' || c.dir === 'k2c') lines.push(h('p', null, 'Antwort: ', h('b', null, c.dir === 'loc' || c.dir === 'c2f' ? c.item.name.de : primaryAnswer(c))));
    if (hint) lines.push(h('p', { class: 'hintmsg' }, icon('bulb'), ' ', hint));
    if (wrongItem && c.dir !== 'loc' && this.s.mode !== 'flug') lines.push(h('p', { class: 'muted small' }, `${c.dir === 'c2f' || c.dir === 'f2c' ? 'Diese Flagge' : answer} gehört ${zu(wrongItem)}${wrongItem.capitals[0] && c.dir !== 'c2f' && c.dir !== 'f2c' ? ` (Hauptstadt ${wrongItem.capitals[0].name.de})` : ''}.`));
    const last = this.s.index + 1 >= this.s.position.of && (v !== 'wrong' || this.s.noRetry) && !(this.placement && !this.placement.done);
    fb.append(...[
      h('div', { class: 'fbhead' }, h('span', { class: 'who', html: mascotSvg(this.p.companion, v === 'correct' ? 'froh' : v === 'almost' ? 'staunt' : 'mitfuehlend', this.p.outfit) }), h('b', null, title), placement ? null : h('span', { class: 'xp' }, `+${xp} XP`)),
      ...lines.filter(Boolean) as Node[],
      placement ? null : this.factBox(c.item),
      h('button', { class: 'btn primary wide', id: 'nextBtn', onclick: () => this.next() }, last ? 'Auswertung' : 'Weiter', ' ', h('kbd', null, 'Enter'))].filter((x): x is Node => !!x));
    this.announce(`${title} ${v !== 'correct' ? 'Antwort: ' + (c.dir === 'loc' || c.dir === 'c2f' ? c.item.name.de : primaryAnswer(c)) : ''}`);
    if (this.p.settings.speak) speak(`${title} ${v !== 'correct' && this.s.mode !== 'flug' ? 'Die Antwort ist ' + (c.dir === 'loc' || c.dir === 'c2f' ? c.item.name.de : primaryAnswer(c)) : ''}`);
    setTimeout(() => {
      fb.scrollIntoView({ block: 'nearest', behavior: this.app.globe.reducedMotion ? 'auto' : 'smooth' });
      (document.getElementById('nextBtn') as HTMLButtonElement | null)?.focus({ preventScroll: true });
    }, 60);
  }

  private revealOnGlobe(wrong: PackItem | null, keepPin = false): void {
    const item = this.card.item;
    const k = this.app.okColors;
    const hl = [{ ids: [item.geoId], color: k.ok, outline: k.okLine }];
    if (wrong) hl.push({ ids: [wrong.geoId], color: k.no, outline: k.noLine });
    this.app.setHighlights(hl);
    const pins = keepPin ? this.app.globe.markers.filter(m => m.id === 'click' || m.id.startsWith('hc')) : [];
    this.app.globe.setMarkers([...this.app.smallMarkers(), ...pins, ...this.app.capitalMarkers(item), { id: 'name-' + item.id, lon: item.label[0], lat: item.label[1], className: 'reveal', html: `<span>${item.name.de}</span>` }]);
    this.app.flyToItem(item, 1000);
  }

  private revealFlight(wrong: PackItem | null, ok: boolean): void {
    const f = this.flight;
    if (!f) return;
    const k = this.app.okColors;
    const crossedIds = [...f.crossed];
    const hl = [
      { ids: crossedIds, color: '#0d7377', outline: '#0d7377', width: 2 },
      { ids: [], geo: { type: 'LineString' as const, coordinates: f.pts }, outline: '#12303b', width: 3.5 },
      { ids: [this.card.item.geoId], color: k.ok, outline: k.okLine },
    ];
    if (wrong && !ok) hl.push({ ids: [wrong.geoId], color: k.no, outline: k.noLine, width: 3 });
    this.app.setHighlights(hl);
    this.app.globe.setMarkers([...this.app.smallMarkers(), ...[f.from, f.to].flatMap(i => this.app.capitalMarkers(i))]);
  }

  private factBox(item: PackItem): HTMLElement {
    const nb = neighborsSorted(item.geoId).map(g => this.app.byGeo.get(g)?.name.de).filter(Boolean) as string[];
    const fact = item.trivia?.length ? item.trivia[Math.floor(Math.random() * item.trivia.length)] : null;
    return h('div', { class: 'factbox' },
      fact ? h('p', { class: 'trivia wide' }, h('b', null, 'Wusstest du? '), fact) : null,
      item.iso2 ? h('span', { class: 'fbflag', html: this.app.flagSvg(item.iso2), role: 'img', 'aria-label': `Flagge ${item.name.de}` }) : null,
      h('span', null, h('small', { class: 'muted' }, 'Hauptstadt'), h('b', null, item.capitals.map(k => k.name.de + (k.role ? ` (${k.role})` : '')).join(', ') || '–')),
      h('span', null, h('small', { class: 'muted' }, 'Einwohner'), h('b', null, fmtPop(item.facts.population))),
      h('span', null, h('small', { class: 'muted' }, 'Region'), h('b', null, item.regions.filter(r => r !== 'arktis').map(r => REGION_NAME[r]).join(', '))),
      nb.length ? h('span', { class: 'wide' }, h('small', { class: 'muted' }, `Nachbarn (${nb.length})`), h('b', null, nb.slice(0, 8).join(', ') + (nb.length > 8 ? ' …' : ''))) : null,
      item.note ? h('p', { class: 'note wide' }, item.note) : null);
  }

  private next(): void {
    if (this.phase !== 'feedback') return;
    this.s.next();
    this.ask();
  }

  // ---------- Ende ----------

  private async quit(): Promise<void> {
    if (this.s.attempts.length && !(await this.app.confirm('Runde beenden? Bisherige Antworten bleiben gespeichert.'))) return;
    if (this.app.play !== this) return;
    clearInterval(this.timer);
    clearTimeout(this.planeTimer);
    stopSpeaking();
    this.app.globe.flyPlane(null);
    this.app.globe.setCrosshair(false);
    this.app.globe.allowDblZoom = true;
    if (this.cfg.special === 'daily' && !this.s.attempts.length) { delete this.p.daily[this.day]; void saveProfile(this.p); }
    if (this.s.attempts.length && !this.placement) this.finish(); else { this.app.play = null; this.app.applyLayers(); if (this.cfg.journey) this.app.renderJourney(this.cfg.journey.chapter); else this.app.renderHome(); }
  }

  private finish(): void {
    clearInterval(this.timer);
    clearTimeout(this.planeTimer);
    this.app.globe.flyPlane(null);
    const sum = this.s.summary();
    const ctx = { cards: this.app.cards, volcanoCount: this.app.volcanoCount, landmarkCount: this.app.landmarkCount };
    let placementInfo: { stufe: StufeDef; n: number } | null = null;
    for (const [i, p] of this.players.entries()) {
      const mine = this.cfg.special === 'duel' ? this.s.attempts.filter((_, k) => this.owner[k] === i) : this.s.attempts;
      const right = mine.filter(a => a.verdict === 'correct').length;
      p.history.push({ t: Date.now(), mode: this.cfg.special ?? this.s.mode, total: mine.length, right });
      if (p.history.length > 200) p.history.splice(0, p.history.length - 200);
      p.stats.rounds++;
      if (mine.length >= 5 && right === mine.length) p.stats.perfectRounds++;
      if (this.cfg.special === 'duel') p.stats.duels++;
      if (this.cfg.special === 'daily') p.daily[this.day] = { score: right, total: this.s.total, t: Date.now() };
      touchStreak(p);
      markDay(p, dayKey());
    }
    if (this.placement) {
      const p = this.players[0];
      const n = this.placement.apply(p, this.app.cards);
      const st = stufe(this.placement.stufe());
      p.placed = { t: Date.now(), level: this.placement.result() };
      placementInfo = { stufe: st, n };
    }
    for (const p of this.players) this.badgesEarned.push(...awardBadges(p, ctx).map(b => ({ p, b })));
    for (const p of this.players) void saveProfile(p);
    const p = this.players[0];
    const lvBefore = levelFromXp(this.xpBefore[0]).level, lvAfter = levelFromXp(p.xp).level;
    this.app.play = null;
    this.app.suppressLabels = false;
    this.app.applyLayers();
    this.app.globe.setCrosshair(false);
    this.app.globe.allowDblZoom = true;
    this.app.setHighlights(sum.wrong.filter(() => this.s.mode !== 'flug').map(a => ({ ids: [a.card.item.geoId], color: this.app.okColors.no })).slice(0, 30));
    this.app.refreshOverlay();
    this.app.globe.setMarkers(this.app.smallMarkers());
    this.app.globe.flyTo(this.app.globe.view.lon, this.app.globe.view.lat, 1.05 * this.app.stageScale, 1200);
    this.app.updateChip();
    if (lvAfter > lvBefore || this.badgesEarned.length) sound('level');
    const rate = sum.total ? sum.right / sum.total : 0;
    if (lvAfter > lvBefore || (rate === 1 && sum.total >= 5) || this.badgesEarned.length) this.app.confetti();
    const badgesBox = this.badgesEarned.length ? h('div', { class: 'newbadges' }, h('h3', null, 'Neue Abzeichen!'),
      h('div', { class: 'badgegrid' }, this.badgesEarned.map(({ p: who, b }) => h('div', { class: 'badgecard on' }, h('span', { class: 'bicon' }, b.icon), h('b', null, b.name), h('small', null, b.desc), this.players.length > 1 ? h('small', null, who.name) : null)))) : null;

    if (this.cfg.special === 'placement' && placementInfo) {
      const pi = placementInfo;
      this.app.showPanel(
        h('div', { class: 'result' }, h('h2', null, 'Einstufung fertig!'),
          h('div', { class: 'score' }, h('b', null, `${sum.right}`), h('span', null, ` von ${sum.total} richtig`)),
          h('p', null, 'Empfohlene Stufe: ', h('b', null, pi.stufe.name), h('small', { class: 'muted block' }, pi.stufe.short)),
          pi.n ? h('p', { class: 'muted' }, `${pi.n} Karten, die du sehr wahrscheinlich schon kannst, sind vorgemerkt – sie kommen seltener dran.`) : null),
        h('div', { class: 'btnrow' },
          pi.stufe.id !== p.stufe ? h('button', { class: 'btn primary', onclick: async () => { p.stufe = pi.stufe.id; p.history.push({ t: Date.now(), mode: 'stufe', total: 0, right: 0 }); await saveProfile(p); this.app.useProfile(p); } }, `Stufe „${pi.stufe.name}“ übernehmen`) : null,
          h('button', { class: 'btn ghost', onclick: () => this.app.renderHome() }, 'Übersicht')),
        badgesBox);
      return;
    }
    if (this.cfg.special === 'duel') {
      const [a, b] = this.scores;
      const winner = a === b ? null : a > b ? 0 : 1;
      this.app.showPanel(
        h('div', { class: 'result' }, h('h2', null, winner === null ? 'Unentschieden!' : `${this.players[winner].name} gewinnt!`),
          h('div', { class: 'duelbar big' }, this.players.map((pl, i) => h('span', { class: 'duelp' + (i === winner ? ' on' : '') }, h('span', { class: 'avatar', style: `background:${pl.color}` }, pl.name[0].toUpperCase()), h('b', null, pl.name), h('span', { class: 'pts' }, String(this.scores[i]))))),
          h('p', { class: 'muted small' }, 'Jede richtige Antwort gibt 2 Punkte, fast richtig 1. Jeder hat Fragen passend zur eigenen Stufe bekommen.')),
        badgesBox,
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn primary', onclick: () => this.app.startPlay(this.cfg) }, 'Revanche!'),
          h('button', { class: 'btn ghost', onclick: () => this.app.renderHome() }, 'Übersicht')));
      return;
    }
    const lastSwitch = p.history.map(x => x.mode).lastIndexOf('stufe');
    const sug = this.cfg.special ? null : suggestStufe(p.stufe, p.history.slice(lastSwitch + 1).filter(x => ['karten', 'auswahl', 'tippen', 'wo', 'heisskalt'].includes(x.mode)).slice(-3));
    const sugDef = sug ? STUFEN.find(s => s.id === sug) : null;
    const cfg = this.cfg;
    const wrongCards = this.s.mode === 'flug' ? [] : [...new Map(sum.wrong.map(a => [a.card.id, a.card])).values()];
    const j = cfg.journey;
    const whole = j && this.s.attempts.length >= this.s.total ? completeStation(p, j.chapter, j.station) : false;
    if (j) { void saveProfile(p); this.app.checkBadges(); }
    if (whole) this.app.confetti();
    const dailyBoard = this.cfg.special === 'daily' ? this.app.dailyBoard(this.day) : null;
    this.app.showPanel(
      h('div', { class: 'result' },
        h('h2', null, this.cfg.special === 'daily' ? (sum.total < this.s.total ? 'Tageschallenge beendet' : 'Tageschallenge geschafft!') : whole ? `Etappe geschafft: ${j!.chapter.name}!` : rate === 1 ? 'Perfekte Runde!' : rate >= 0.7 ? 'Sehr gut!' : rate >= 0.4 ? 'Gut gemacht!' : 'Schon wieder etwas gelernt!'),
        h('div', { class: 'score' }, h('b', null, `${sum.right}`), h('span', null, ` von ${sum.total} richtig`), sum.almost ? h('small', { class: 'muted block' }, `${sum.almost} fast richtig`) : null),
        h('p', null, h('b', null, `+${sum.xp} XP`), lvAfter > lvBefore ? h('span', { class: 'badge lvl' }, ` Level ${lvAfter} erreicht!`) : null),
        says(p, rate === 1 ? 'Alles gewusst! Magst du es beim nächsten Mal etwas kniffliger?' : rate >= 0.7 ? 'Das meiste sitzt. Den Rest frische ich mit dir auf, bevor du es vergisst.' : 'Jeder Versuch hilft beim Merken – auch die falschen. Die Länder kommen bald wieder vorbei.', rate >= 0.7 ? 'froh' : 'ruhig')),
      stampRow(this.newStamps),
      dailyBoard,
      badgesBox,
      sugDef ? h('div', { class: 'suggest' }, h('p', null, STUFEN.findIndex(s => s.id === sug) > STUFEN.findIndex(s => s.id === p.stufe)
        ? `Das läuft richtig gut! Möchtest du auf „${sugDef.name}“ wechseln?`
        : `Vielleicht ist „${sugDef.name}“ gerade angenehmer?`),
        h('button', { class: 'btn small', onclick: async () => { p.stufe = sugDef.id; p.history.push({ t: Date.now(), mode: 'stufe', total: 0, right: 0 }); await this.app.save(); this.app.useProfile(p); } }, `Zu ${sugDef.name} wechseln`)) : null,
      wrongCards.length ? h('div', null, h('h3', null, 'Das übst du noch'), h('ul', { class: 'wrongs' }, wrongCards.map(c =>
        h('li', null, h('button', { class: 'link', onclick: () => this.app.renderInfo(c.item) }, c.dir === 'c2k' || c.dir === 'c2f' || c.dir === 'f2c' ? c.item.name.de : primaryAnswer(c)), ' → ', h('b', null, c.dir === 'c2k' ? primaryAnswer(c) : c.dir === 'k2c' ? c.item.capitals.map(k => k.name.de).join(' / ') : c.item.regions.map(r => REGION_NAME[r]).join(', ')))))) : null,
      j ? h('div', { class: 'stack' }, journeyButtons(this.app, j)) : h('div', { class: 'btnrow' },
        wrongCards.length && !this.cfg.special ? h('button', { class: 'btn primary', onclick: () => this.app.replay(wrongCards, cfg) }, 'Fehler üben') : null,
        this.cfg.special === 'daily' ? null : h('button', { class: 'btn' + (wrongCards.length ? '' : ' primary'), onclick: () => this.app.startPlay(cfg) }, 'Neue Runde'),
        h('button', { class: 'btn ghost', onclick: () => this.app.renderHome() }, 'Übersicht')),
    );
  }

  /** Tastatur; true = verarbeitet. */
  onKey(e: KeyboardEvent, typing: boolean): boolean {
    if (e.key === 'Escape') { e.preventDefault(); if (!document.querySelector('dialog[open]')) void this.quit(); return true; }
    if (typing) return false;
    if (this.phase === 'feedback' && e.key === 'Enter') { e.preventDefault(); this.next(); return true; }
    const ui = this.uiMode();
    if (ui === 'karten') {
      if (this.phase === 'ask' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); this.flip(); return true; }
      if (this.phase === 'flipped' && ['1', '2', '3'].includes(e.key)) { this.grade(({ '1': 3, '2': 2, '3': 1 } as const)[e.key as '1']); return true; }
    }
    if ((ui === 'auswahl' || ui === 'detektiv' || ui === 'flug') && this.phase === 'ask' && /^[1-6]$/.test(e.key)) {
      const o = this.options[+e.key - 1];
      if (o) { this.choose(o.item); return true; }
    }
    if (ui === 'detektiv' && this.phase === 'ask' && (e.key === 'h' || e.key === 'H')) {
      (this.body.querySelector('.btnrow .btn') as HTMLButtonElement | null)?.click();
      return true;
    }
    return false;
  }
}
