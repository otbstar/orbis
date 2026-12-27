// Hauptanwendung: Oberfläche, Profile, Ebenen, Entdecker-Modus, Start von Runden.
// Änderungen dieser Datei ab 0.3.1:
// 0.3.1 (2026-12-27) Kopfzeile vor dem ersten Profil: Logo, Ebenen, Hell/Dunkel und Zahnrad funktionieren,
//                    Profil-Chip erst mit Profil sichtbar; gewähltes Design wird ins neue Profil übernommen
// 0.3.2 (2026-12-27) quizHide(): einzelne Fragen blenden verräterische Ebenen (Ländernamen, Hauptstädte) aus
// 0.3.3 (2026-12-27) Einstellung „Suchaufgaben auf der flachen Karte“
// 0.4.0 (2026-12-27) Hintergrund-Geklimper: Knopf in der Kopfzeile, Schalter und Lautstärke in den Einstellungen
import { GlobeView, type BaseLayer, type LabelSpec, type PointMarker } from '../globe/renderer';
import { bboxDegrees, centroidOf, countryById, neighborsSorted, rotateGeometry } from '../globe/geo';
import { VOLCANOES } from '../globe/effects';
import { BADGES, awardBadges, dailyCards } from '../game/extras';
import { dayKey } from '../game/profiles';
import { areaKm2 } from '../globe/geo';
import { geoCentroid } from 'd3-geo';
import landmarksJson from '../data/landmarks.json';
import flagsJson from '../data/flags.json';
import { MASTERY, POLITICAL, POLITICAL_DARK, type FillStyle, type Highlight } from '../globe/overlay';
import { acceptedAnswers, cardsOf, dueCount, pickCards, DIR_LABEL, type Filter, type Source } from '../game/cards';
import { normalizeForms } from '../game/answer';
import { MODES, type ModeId } from '../game/session';
import { mastery } from '../game/leitner';
import { STUFEN, stufe, levelFromXp } from '../game/stufen';
import {
  createProfile, deleteProfile, exportJson, getActiveId, loadProfiles, parseImport, saveProfile, setActiveId, storageIsVolatile,
} from '../game/profiles';
import type { Card, CompanionId, Direction, Pack, PackItem, Profile, RegionId, StufeId } from '../game/types';
import { REGIONS, REGION_NAME } from './regions';
import { clear, fmtPop, h, icon } from './dom';
import { setSound } from './sound';
import { initAmbient, setAmbient, setAmbientMood } from './ambient';
import { Play } from './play';
import { shape, type Activity, type JourneyRef } from './activity';
import { Check, Explore, Hunt, Puzzle, Trip } from './handson';
import { LABS, createLab, type LabId } from './lab';
import { COMPANIONS, companion, greeting, mascotSvg, says } from './mascot';
import { ART } from './art';
import { shuffled } from '../game/handson';
import { nom, von } from '../game/grammar';
import { CHAPTERS, OUTFITS, STATION_NAME, chapterDone, chapterIds, daysAway, nextStep, stampCount, stationKey, stationsOf, week, type Chapter, type StationKind } from '../game/journey';
import packJson from '../../data/packs/laender-hauptstaedte.json';
import texPhys from '../data/tex/physisch.webp';
import texSat from '../data/tex/satellit.webp';
import texNight from '../data/tex/nacht.webp';

export const VERSION = '0.4.0';

export interface PlayConfig {
  mode: ModeId; dirs: Direction[]; regions: RegionId[]; maxDifficulty: number; source: Source; count: number;
  /** Sonderrunden */
  special?: 'daily' | 'placement' | 'duel';
  /** Duell: zwei Profil-Kennungen */
  players?: string[];
  /** Station der Weltreise */
  journey?: JourneyRef;
}

interface Landmark { name: string; emoji: string; kind: string; lat: number; lon: number; land: string; fact: string }

const STATUS_LABEL: Record<string, string> = {
  un: 'UN-Mitglied', observer: 'UN-Beobachterstaat', disputed: 'umstrittener Status', territory: 'Gebiet mit ungeklärtem Status',
};

export class App {
  globe!: GlobeView;
  pack = packJson as unknown as Pack;
  cards: Card[] = cardsOf(this.pack);
  items = new Map<string, PackItem>(this.pack.items.map(i => [i.id, i]));
  byGeo = new Map<string, PackItem>(this.pack.items.map(i => [i.geoId, i]));
  profiles: Profile[] = [];
  profile!: Profile;
  panel = document.getElementById('panel')!;
  play: Activity | null = null;
  highlights: Highlight[] = [];
  /** Beschriftungen während einer Abfrage ausblenden (sonst wäre die Antwort sichtbar). */
  suppressLabels = false;
  /** Nur die Hauptstädte ausblenden (Fragen nach Hauptstädten), Ländernamen bleiben. */
  suppressCapitals = false;
  base: BaseLayer = 'politisch';
  userLayers = { borders: true, graticule: false, labels: true, capitals: false, clouds: true, volcanoes: true, landmarks: true };
  cfg: PlayConfig = { mode: 'auswahl', dirs: ['c2k'], regions: ['welt'], maxDifficulty: 2, source: 'gemischt', count: 10 };
  private media = window.matchMedia('(prefers-color-scheme: dark)');
  /** Design, solange es noch kein Profil gibt (wird beim Anlegen übernommen) */
  private themePref: 'auto' | 'hell' | 'dunkel' = 'auto';
  /** Geklimper, solange es noch kein Profil gibt (wird beim Anlegen übernommen) */
  private ambientPref = { on: true, vol: 0.5 };
  private reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  async start(): Promise<void> {
    const stage = document.getElementById('stage')!;
    try {
      this.globe = new GlobeView(stage, { physisch: texPhys, satellit: texSat, nacht: texNight });
    } catch (e) {
      stage.appendChild(h('div', { class: 'nogl' }, 'Dein Browser kann leider kein WebGL darstellen – der Globus braucht WebGL. Bitte einen aktuellen Browser verwenden oder die Hardwarebeschleunigung einschalten.'));
      throw e;
    }
    const fit = () => { const wide = window.innerWidth > 760, q = this.panel.getBoundingClientRect(); this.globe.setPad(wide ? Math.max(0, stage.getBoundingClientRect().right - q.left) : 0); };
    new ResizeObserver(fit).observe(stage);
    fit();
    this.globe.onCountryClick = (id, lon, lat) => this.onGlobeClick(id, lon, lat);
    stage.appendChild(document.getElementById('legend')!);
    this.globe.setLabels(this.buildLabels());
    this.media.addEventListener('change', () => this.applyTheme());
    this.buildTopbar();
    this.applyTheme(); // Symbol für Hell/Dunkel schon vor dem ersten Profil
    initAmbient();
    this.applyAmbient(); // spielt ab dem ersten Klick, auch schon auf der Startseite
    this.profiles = await loadProfiles();
    const active = await getActiveId();
    const p = this.profiles.find(x => x.id === active) ?? this.profiles[0];
    if (p) this.useProfile(p); else this.renderOnboarding();
    this.globe.setBase(this.base);
    this.applyLayers();
    this.globe.flyTo(10, 30, 0.94 * this.stageScale, 1);
    document.addEventListener('keydown', e => this.onKey(e));
    this.panel.addEventListener('pointerdown', () => this.globe.poke());
    // Ebenen-Menü schließt bei Klick außerhalb
    document.addEventListener('pointerdown', e => {
      const pop = document.getElementById('layers')!;
      const t = e.target as Node;
      if (!pop.hidden && !pop.contains(t) && !document.getElementById('layersBtn')!.contains(t)) pop.hidden = true;
    }, true);
    if (storageIsVolatile()) this.toast('Hinweis: Dieser Browser erlaubt keine dauerhafte Speicherung. Fortschritt bitte exportieren.');
  }

  // ---------- Profile ----------

  useProfile(p: Profile): void {
    this.profile = p;
    void setActiveId(p.id);
    setSound(p.settings.sound);
    this.cfg.maxDifficulty = stufe(p.stufe).maxDifficulty;
    this.cfg.count = stufe(p.stufe).roundLength;
    document.body.classList.toggle('kid', p.stufe === 'entdecker');
    document.body.classList.toggle('noeffects', !p.settings.effects);
    document.body.classList.toggle('nobuddy', !p.settings.buddy);
    this.globe.reducedMotion = !p.settings.effects || this.reduce.matches;
    this.applyLayers();
    this.applyTheme();
    this.applyAmbient();
    this.updateChip();
    this.refreshOverlay();
    this.renderHome();
  }

  async save(): Promise<void> {
    try {
      await saveProfile(this.profile);
    } catch (e) {
      this.toast('Speichern fehlgeschlagen – bitte Fortschritt exportieren. (' + ((e as Error)?.message ?? e) + ')');
    }
    this.updateChip();
  }

  applyTheme(): void {
    const t = this.profile?.settings.theme ?? this.themePref;
    const dark = t === 'dunkel' || (t === 'auto' && this.media.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const tb = document.getElementById('themeBtn');
    if (tb) { clear(tb); tb.append(icon(dark ? 'sun' : 'moon')); }
    this.globe.setDark(dark);
    if (this.play?.repaint) this.play.repaint(); else this.refreshOverlay();
  }

  async toggleTheme(): Promise<void> {
    if (!this.profile) { this.themePref = this.dark ? 'hell' : 'dunkel'; this.applyTheme(); return; }
    this.profile.settings.theme = this.dark ? 'hell' : 'dunkel';
    await this.save();
    this.applyTheme();
  }

  get dark(): boolean { return document.documentElement.dataset.theme === 'dark'; }

  // ---------- Geklimper ----------

  get ambientOn(): boolean { return this.profile?.settings.ambient ?? this.ambientPref.on; }
  get ambientVol(): number { return this.profile?.settings.ambientVol ?? this.ambientPref.vol; }

  applyAmbient(): void {
    setAmbient(this.ambientOn, this.ambientVol);
    const b = document.getElementById('musicBtn');
    if (b) {
      clear(b);
      b.append(icon(this.ambientOn ? 'speaker' : 'mute'));
      b.setAttribute('aria-pressed', String(this.ambientOn));
      b.title = this.ambientOn ? 'Geklimper ausschalten' : 'Geklimper einschalten';
    }
  }

  async setAmbientOpts(on: boolean, vol: number): Promise<void> {
    if (this.profile) { this.profile.settings.ambient = on; this.profile.settings.ambientVol = vol; await this.save(); }
    else this.ambientPref = { on, vol };
    this.applyAmbient();
  }

  /** Schalter und Lautstärkeregler (Einstellungen mit und ohne Profil) */
  ambientControls(): HTMLElement[] {
    const pct = h('span', { class: 'muted small' }, `${Math.round(this.ambientVol * 100)} %`);
    return [
      h('label', { class: 'row' }, h('input', { type: 'checkbox', id: 'ambientChk', checked: this.ambientOn, onchange: (e: Event) => void this.setAmbientOpts((e.target as HTMLInputElement).checked, this.ambientVol) }),
        h('span', null, 'Sanftes Geklimper im Hintergrund', h('small', { class: 'muted block' }, 'Leise Glöckchen-Melodie, während Fragen noch leiser. Auch über den Lautsprecher-Knopf oben.'))),
      h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Lautstärke'),
        h('input', { type: 'range', id: 'ambientVol', class: 'range', min: 0, max: 100, step: 5, value: String(Math.round(this.ambientVol * 100)), 'aria-label': 'Lautstärke des Geklimpers',
          oninput: (e: Event) => { const v = +(e.target as HTMLInputElement).value / 100; pct.textContent = `${Math.round(v * 100)} %`; setAmbient(this.ambientOn, v); },
          onchange: (e: Event) => void this.setAmbientOpts(this.ambientOn, +(e.target as HTMLInputElement).value / 100) }), pct),
    ];
  }

  // ---------- Globus-Darstellung ----------

  itemMastery(item: PackItem): number {
    const cs = this.cards.filter(c => c.item === item);
    const seen = cs.filter(c => this.profile.progress[c.id]?.seen);
    if (!seen.length) return 0;
    const avg = cs.reduce((s, c) => s + mastery(this.profile.progress[c.id]), 0) / cs.length;
    return Math.max(1, Math.min(5, Math.round(avg * 5)));
  }

  refreshOverlay(): void {
    if (!this.globe) return;
    if (this.mapStyle) { this.globe.drawOverlay({ fill: this.mapStyle.fill, lakes: this.dark ? '#1a4a58' : '#35808f' }, this.mapStyle.key); this.drawHighlights(); return; }
    const base = this.base;
    const pal = this.dark ? POLITICAL_DARK : POLITICAL;
    const palette = this.profile?.settings.palette ?? 'standard';
    const masteryCols = MASTERY[palette];
    const ocean = this.dark ? '#1a4a58' : '#35808f';
    const mcache = new Map<string, number>();
    if (base === 'wissen' && this.profile) for (const it of this.pack.items) mcache.set(it.geoId, this.itemMastery(it));
    const key = [base, this.dark, palette, base === 'wissen' ? [...mcache.values()].join('') : ''].join('|');
    this.globe.drawOverlay({
      fill: (id, c) => {
        if (base === 'politisch') {
          if (id === 'ATA') return { color: this.dark ? '#c4d3d6' : '#f6f7f2', alpha: 1 };
          return this.byGeo.has(id) ? { color: pal[(c - 1 + 7) % 7], alpha: 1 } : { color: this.dark ? '#5b6f73' : '#e3dfcf', alpha: 1 };
        }
        if (base === 'wissen') {
          if (!this.byGeo.has(id)) return { color: this.dark ? '#3a4048' : '#e4e2dc', alpha: 1 };
          return { color: masteryCols[mcache.get(id) ?? 0], alpha: 1 };
        }
        return undefined;
      },
      lakes: base === 'politisch' || base === 'wissen' ? ocean : undefined,
    }, key);
    this.drawHighlights();
  }

  private drawHighlights(): void {
    const hl: Highlight[] = [...this.highlights];
    if (this.profile?.settings.includeSpecial && !this.play) {
      hl.unshift({ ids: this.pack.items.filter(i => i.status !== 'un').map(i => i.geoId), outline: '#7a4fa3', dash: true, width: 2 });
    }
    this.globe.drawHighlights(hl);
  }

  /** Farben für richtig/falsch – bei farbenblind-sicherer Palette Blau/Orange statt Grün/Rot. */
  get okColors(): { ok: string; okLine: string; no: string; noLine: string } {
    return this.profile?.settings.palette === 'farbenblind'
      ? { ok: '#2563eb', okLine: '#1e3a8a', no: '#f97316', noLine: '#9a3412' }
      : { ok: '#22c55e', okLine: '#15803d', no: '#ef4444', noLine: '#b91c1c' };
  }

  setBase(b: BaseLayer): void {
    this.base = b;
    this.globe.setBase(b);
    this.refreshOverlay();
    document.getElementById('legend')!.hidden = b !== 'wissen';
    this.renderLegend();
  }

  applyLayers(): void {
    document.body.classList.toggle('spiel', !!this.play);
    setAmbientMood(this.play ? 'spiel' : 'ruhig'); // während Fragen leiser und sparsamer
    this.globe.fx.clouds = this.userLayers.clouds && !!this.profile?.settings.effects && !(this.play && !(this.play instanceof Play));
    this.globe.fx.waves = !!this.profile?.settings.effects;
    this.globe.fx.idleSpin = !!this.profile?.settings.effects && !this.play;
    this.globe.fx.cloudDim = !!this.play;
    this.globe.setDecor(this.play ? [] : [...(this.userLayers.volcanoes ? this.volcanoMarkers() : []), ...(this.userLayers.landmarks ? this.landmarkMarkers() : [])]);
    this.globe.dayNight.on = this.sunOverride || !!this.profile?.settings.daynight;
    this.globe.setLayers({
      borders: this.userLayers.borders,
      graticule: this.userLayers.graticule || this.forceGrat,
      labels: this.userLayers.labels && !this.suppressLabels,
      capitals: this.userLayers.capitals && !this.suppressLabels && !this.suppressCapitals,
    });
  }

  buildLabels(): LabelSpec[] {
    const out: LabelSpec[] = [];
    for (const it of this.pack.items) {
      out.push({ id: it.id, text: it.name.de, lon: it.label[0], lat: it.label[1], rank: it.difficulty, kind: 'country' });
      it.capitals.forEach((c, i) => out.push({ id: it.id + i, text: c.name.de, lon: c.lon, lat: c.lat, rank: Math.min(5, it.difficulty + i), kind: 'capital' }));
    }
    return out;
  }

  readonly landmarks = landmarksJson as Landmark[];
  get volcanoCount(): number { return VOLCANOES.length; }
  get landmarkCount(): number { return this.landmarks.length; }

  /** Flagge als eigenständiges Bild (SVG-IDs kollidieren sonst, wenn mehrere Flaggen gleichzeitig sichtbar sind) */
  flagSvg(iso2: string): string {
    const svg = (flagsJson as Record<string, string>)[iso2];
    return svg ? `<img alt="" draggable="false" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">` : '';
  }

  volcanoMarkers(): PointMarker[] {
    return VOLCANOES.map((v, i) => ({
      id: 'vulkan-' + i, lon: v.lon, lat: v.lat, className: 'volcano', minZoom: 1.2,
      html: '<i></i>', title: `${v.name} (${v.land}) – Vulkan`,
      onClick: () => { this.toast(`Vulkan ${v.name}, ${v.land}: ${v.fact}`); this.discover('volcanoes', v.name); },
    }));
  }

  landmarkMarkers(): PointMarker[] {
    return this.landmarks.map((l, i) => ({
      id: 'lm-' + i, lon: l.lon, lat: l.lat, className: 'landmark ' + l.kind, minZoom: 1.6,
      html: `<span>${l.emoji}</span>`, title: `${l.name} (${l.land})`,
      onClick: () => { this.toast(`${l.emoji} ${l.name} – ${l.land}: ${l.fact}`); this.discover('landmarks', l.name); },
    }));
  }

  /** Entdeckungen zählen (für Abzeichen) */
  private discover(kind: 'volcanoes' | 'landmarks', name: string): void {
    const st = this.profile.stats[kind];
    if (st.includes(name)) return;
    st.push(name);
    this.checkBadges();
    void this.save();
  }

  checkBadges(): void {
    const got = awardBadges(this.profile, { cards: this.cards, volcanoCount: this.volcanoCount, landmarkCount: this.landmarkCount });
    if (got.length) {
      setTimeout(() => this.toast(`Neues Abzeichen: ${got.map(b => b.icon + ' ' + b.name).join(', ')}`), 2500);
      this.confetti();
    }
  }

  /** Rangliste der Tageschallenge über alle Profile auf diesem Gerät */
  dailyBoard(day: string): HTMLElement {
    const rows = this.profiles.filter(p => p.daily[day]).sort((a, b) => b.daily[day].score - a.daily[day].score || a.daily[day].t - b.daily[day].t);
    return h('div', { class: 'board' }, h('h3', null, 'Heute in der Familie'),
      rows.length ? h('ol', null, rows.map(p => h('li', null, h('span', { class: 'avatar', style: `background:${p.color}` }, p.name[0].toUpperCase()), h('b', null, p.name), h('span', null, `${p.daily[day].score} / ${p.daily[day].total}`))))
        : h('p', { class: 'muted small' }, 'Noch niemand hat heute gespielt.'),
      h('p', { class: 'muted small' }, 'Alle Profile bekommen heute dieselben 10 Fragen.'));
  }

  /** Kleine Staaten bekommen klickbare Punkte, damit man sie überhaupt treffen kann. */
  smallMarkers(filter?: (i: PackItem) => boolean): PointMarker[] {
    return this.pack.items.filter(i => bboxDegrees(i.geoId) < 1.6 && (!filter || filter(i))).map(i => ({
      id: 'small-' + i.id, lon: i.label[0], lat: i.label[1], className: 'small', minZoom: this.play ? 0.9 : 2.2,
      title: this.suppressLabels ? 'Kleiner Staat' : i.name.de,
      onClick: () => this.onGlobeClick(i.geoId, i.label[0], i.label[1]),
    }));
  }

  capitalMarkers(item: PackItem, cls = 'cap'): PointMarker[] {
    return item.capitals.map((c, i) => ({ id: `cap-${item.id}-${i}`, lon: c.lon, lat: c.lat, className: cls, html: `<span>${c.name.de}</span>` }));
  }

  flyToItem(item: PackItem, ms = 1200): void {
    const c = centroidOf(item.geoId) ?? [item.label[0], item.label[1]];
    const size = bboxDegrees(item.geoId);
    const zoom = Math.max(1.3, Math.min(14, 42 / Math.max(size, 2.5)));
    const big = ['RUS', 'USA', 'CAN', 'CHN', 'FRA', 'NZL', 'FJI', 'KIR'].includes(item.geoId);
    this.globe.flyTo(big ? item.label[0] : c[0], big ? item.label[1] : c[1], big ? Math.max(1.4, zoom) : zoom, ms);
  }

  setHighlights(h: Highlight[]): void {
    this.highlights = h;
    if (this.profile) this.drawHighlights();
  }

  // ---------- Klick auf den Globus ----------

  onGlobeClick(geoId: string | null, lon: number, lat: number): void {
    if (this.play) { this.play.onGlobeClick(geoId, lon, lat); return; }
    if (this.trueSize) { this.trueSize.to = [lon, lat]; this.drawTrueSize(); return; }
    const item = geoId ? this.byGeo.get(geoId) : undefined;
    if (item) this.renderInfo(item);
  }

  // ---------- Kopfzeile ----------

  private buildTopbar(): void {
    const bar = document.getElementById('topbar')!;
    const regionSel = h('select', { class: 'sel', 'aria-label': 'Zu Region springen', onchange: (e: Event) => {
      const r = REGIONS.find(x => x.id === (e.target as HTMLSelectElement).value);
      if (r) this.globe.flyTo(r.lon, r.lat, r.zoom * (this.globe.isFlat ? 1.15 : 1), 1500);
    } }, REGIONS.map(r => h('option', { value: r.id }, r.name)));
    const flatBtn = h('button', { class: 'btn ghost', title: 'Zwischen Globus und flacher Karte wechseln (Taste M)', onclick: () => this.toggleFlat() }, icon('map'), h('span', { class: 'lbl-txt' }, '2D-Karte'));
    flatBtn.id = 'flatBtn';
    const layerBtn = h('button', { class: 'btn ghost', id: 'layersBtn', 'aria-haspopup': 'true', title: 'Kartenebenen', onclick: () => this.toggleLayers() }, icon('layers'), h('span', { class: 'lbl-txt' }, 'Ebenen'));
    const themeBtn = h('button', { class: 'btn ghost icon-only', id: 'themeBtn', title: 'Hell/Dunkel umschalten (Taste D)', 'aria-label': 'Hell/Dunkel umschalten', onclick: () => void this.toggleTheme() });
    const musicBtn = h('button', { class: 'btn ghost icon-only', id: 'musicBtn', 'aria-label': 'Geklimper an/aus', onclick: () => void this.setAmbientOpts(!this.ambientOn, this.ambientVol) });
    const chip = h('button', { class: 'chip', id: 'chip', hidden: true, onclick: () => this.renderProfiles() });
    const settings = h('button', { class: 'btn ghost icon-only', title: 'Einstellungen', 'aria-label': 'Einstellungen', onclick: () => this.renderSettings() }, icon('gear'));
    const brand = h('button', { class: 'brand', title: 'Übersicht', onclick: () => { if (this.play) return; if (this.profile) this.renderHome(); else this.renderOnboarding(); } }, icon('globe'), h('b', null, 'ORBIS'));
    clear(bar);
    bar.append(brand, regionSel, flatBtn, layerBtn, h('div', { class: 'grow' }), musicBtn, themeBtn, chip, settings);
  }

  toggleFlat(): void {
    const flat = !this.globe.isFlat;
    this.globe.setMorph(flat);
    const b = document.getElementById('flatBtn')!;
    clear(b);
    b.append(icon(flat ? 'globe' : 'map'), h('span', { class: 'lbl-txt' }, flat ? '3D-Globus' : '2D-Karte'));
  }

  updateChip(): void {
    const chip = document.getElementById('chip');
    if (!chip || !this.profile) return;
    const lv = levelFromXp(this.profile.xp);
    chip.hidden = false;
    clear(chip);
    chip.append(
      h('span', { class: 'avatar', style: `background:${this.profile.color}` }, this.profile.name.slice(0, 1).toUpperCase()),
      h('span', { class: 'chip-txt' }, h('b', null, this.profile.name), h('small', null, `Level ${lv.level}`)),
      h('span', { class: 'xpbar', title: `${lv.into} / ${lv.need} XP bis Level ${lv.level + 1}` }, h('i', { style: `width:${Math.round(lv.into / lv.need * 100)}%` })),
    );
  }

  private toggleLayers(): void {
    const pop = document.getElementById('layers')!;
    if (!pop.hidden) { pop.hidden = true; return; }
    clear(pop);
    const bases: [BaseLayer, string][] = [['politisch', 'Politisch'], ['physisch', 'Physisch (Relief)'], ['satellit', 'Satellit'], ['nacht', 'Nachtlichter (Besiedelung)'], ...(this.profile ? [['wissen', 'Wissens-Globus'] as [BaseLayer, string]] : [])];
    pop.append(...[
      h('h3', null, 'Basiskarte'),
      ...bases.map(([id, name]) => h('label', { class: 'row' }, h('input', { type: 'radio', name: 'base', checked: this.base === id, onchange: () => this.setBase(id) }), name)),
      h('h3', null, 'Überlagerungen'),
      ...([['borders', 'Ländergrenzen'], ['graticule', 'Gradnetz, Äquator, Wende- und Polarkreise'], ['labels', 'Ländernamen'], ['capitals', 'Hauptstädte'], ['clouds', 'Ziehende Wolken'], ['volcanoes', 'Aktive Vulkane'], ['landmarks', 'Wahrzeichen und Tiere']] as const).map(([k, name]) =>
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: this.userLayers[k], onchange: (e: Event) => { this.userLayers[k] = (e.target as HTMLInputElement).checked; this.applyLayers(); } }), name)),
      this.profile ? h('h3', null, 'Tag und Nacht') : null,
      this.profile ? h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: this.profile.settings.daynight, onchange: async (e: Event) => { this.profile.settings.daynight = (e.target as HTMLInputElement).checked; await this.save(); this.applyLayers(); this.globe.request(); this.renderSunControls(); } }), 'Tag-Nacht-Grenze (live)') : null,
      h('div', { id: 'sunctl' }),
      h('p', { class: 'muted small' }, 'Weitere Ebenen (Topografie mit Meerestiefen, Bevölkerungsdichte, Landnutzung, Klima, Zeitzonen) folgen.'),
      h('button', { class: 'btn small', onclick: () => (pop.hidden = true) }, 'Schließen'),
    ].filter((x): x is NonNullable<typeof x> => !!x));
    pop.hidden = false;
    this.renderSunControls();
  }

  private sunBase = 0;
  private sunHours = 0;
  private sunSeason = 'jetzt';
  /** Sonnen-Simulator: Uhrzeit und Jahreszeit verschieben */
  renderSunControls(): void {
    const box = document.getElementById('sunctl');
    if (!box) return;
    clear(box);
    if (!this.profile?.settings.daynight) return;
    const dn = this.globe.dayNight;
    const label = h('p', { class: 'small' });
    const upd = () => {
      const d = this.globe.sunDate();
      label.textContent = `Zeit: ${d.toLocaleString('de-DE', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })} (deine Uhrzeit)`;
      this.globe.request();
    };
    const now = new Date();
    const seasonOffset = (m: number, d: number) => {
      const t = new Date(now); t.setMonth(m, d);
      return Math.round((t.getTime() - now.getTime()) / 3600_000);
    };
    const slider = h('input', { type: 'range', min: -12, max: 12, step: 0.5, value: String(this.sunHours), 'aria-label': 'Stunden verschieben', class: 'range', oninput: (e: Event) => {
      this.sunHours = +(e.target as HTMLInputElement).value;
      dn.offsetHours = this.sunBase + this.sunHours; upd();
    } });
    const season = h('select', { class: 'sel', 'aria-label': 'Jahreszeit', onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value;
      this.sunSeason = v;
      this.sunBase = v === 'jetzt' ? 0 : v === 'juni' ? seasonOffset(5, 21) : v === 'dez' ? seasonOffset(11, 21) : v === 'maerz' ? seasonOffset(2, 20) : seasonOffset(8, 23);
      dn.offsetHours = this.sunBase + this.sunHours; upd();
    } }, [['jetzt', 'heute'], ['maerz', '20. März (Frühlingsanfang)'], ['juni', '21. Juni (längster Tag bei uns)'], ['sept', '23. September (Herbstanfang)'], ['dez', '21. Dezember (kürzester Tag bei uns)']].map(([v, n]) => h('option', { value: v, selected: v === this.sunSeason }, n)));
    box.append(h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Uhrzeit'), slider), h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Datum'), season), label,
      h('p', { class: 'muted small' }, 'Die Sonne steht senkrecht über dem gelben Sonnenpunkt. Probier den 21. Juni und den 21. Dezember – und schau, wo Polartag ist!'));
    upd();
  }

  renderLegend(): void {
    const el = document.getElementById('legend')!;
    clear(el);
    const cols = MASTERY[this.profile?.settings.palette ?? 'standard'];
    const names = ['unbekannt', 'gesehen', 'lerne ich', 'wird besser', 'gut', 'sicher'];
    el.append(h('b', null, 'Wissens-Globus'), ...cols.map((c, i) => h('span', { class: 'lg' }, h('i', { style: `background:${c}` }), names[i])));
  }

  // ---------- Panels ----------

  showPanel(...children: (Node | string | null | false)[]): void {
    clear(this.panel);
    for (const c of children) if (c) this.panel.append(c);
    this.panel.scrollTop = 0;
    this.panel.hidden = false;
  }

  panelHead(title: string, back?: () => void): HTMLElement {
    return h('div', { class: 'phead' },
      back ? h('button', { class: 'btn ghost icon-only', 'aria-label': 'Zurück', onclick: back }, icon('back')) : null,
      h('h2', null, title));
  }

  filterFor(cfg: PlayConfig): Filter {
    return { dirs: cfg.dirs, regions: cfg.regions, maxDifficulty: cfg.maxDifficulty, includeSpecial: this.profile.settings.includeSpecial };
  }

  // ---------- Startseite ----------

  /** Faktor für Kamera-Zoom auf schmalen Bühnen (Handy hochkant) */
  get stageScale(): number {
    const el = this.globe.el;
    return Math.max(0.62, Math.min(1, this.globe.freeWidth / Math.max(1, el.clientHeight)));
  }

  private mapStyle: { key: string; fill: (id: string, c: number) => FillStyle | undefined } | null = null;
  /** Kartenbild eines Spiels (z. B. leere Puzzle-Felder); null = normale Karte */
  setMapStyle(s: { key: string; fill: (id: string, c: number) => FillStyle | undefined } | null): void {
    if (s && !this.mapStyle && this.base !== 'politisch') this.globe.setBase('politisch');
    if (!s && this.mapStyle && this.base !== 'politisch') this.globe.setBase(this.base);
    this.mapStyle = s;
    this.refreshOverlay();
  }
  politicalColor(c: number): string { return (this.dark ? POLITICAL_DARK : POLITICAL)[(c - 1 + 7) % 7]; }
  sunOverride = false;
  private forceGrat = false;
  userGraticule(on: boolean): void { this.forceGrat = on; this.applyLayers(); }

  /**
   * Für die aktuelle Frage Ebenen ausblenden, die die Lösung verraten würden (die eigenen Einstellungen bleiben).
   * Gibt einen kurzen Hinweis zurück, wenn dadurch etwas Eingeschaltetes verschwindet, sonst null.
   */
  quizHide(names: boolean, capitals: boolean, what = 'Frage'): string | null {
    this.suppressLabels = names;
    this.suppressCapitals = capitals;
    this.applyLayers();
    this.globe.setMarkers(this.smallMarkers()); // Kleinstaaten: Name im Tooltip nur, wenn Namen erlaubt
    const gone = [names && this.userLayers.labels ? 'Ländernamen' : '', (names || capitals) && this.userLayers.capitals ? 'Hauptstädte' : ''].filter(Boolean);
    return gone.length ? `${gone.join(' und ')} sind bei dieser ${what} ausgeblendet – sonst wäre die Lösung schon zu sehen.` : null;
  }

  /** Mitmach-Spiel beendet: Globus wieder normal */
  endActivity(): void {
    this.play = null;
    this.suppressLabels = false;
    this.suppressCapitals = false;
    this.globe.setVectors([]);
    this.setHighlights([]);
    this.applyLayers();
    this.refreshOverlay();
    this.globe.setMarkers(this.smallMarkers());
    this.updateChip();
  }

  private run(a: Activity): void { this.trueSize = null; this.play = a; this.globe.setVectors([]); this.setHighlights([]); this.applyLayers(); a.begin(); }

  startPuzzle(view: [number, number, number], ids: string[], title: string, j?: JourneyRef): void { this.run(new Puzzle(this, ids, view, title, j)); }
  startTrip(ids: string[], j?: JourneyRef): void { this.run(new Trip(this, ids, j)); }
  startCheck(ids: string[], j?: JourneyRef): void { this.run(new Check(this, ids, j ? 6 : 8, j)); }
  startHunt(): void { this.run(new Hunt(this)); }
  startLab(id: LabId): void { this.run(createLab(this, id)); }

  startStation(c: Chapter, k: StationKind): void {
    const ids = chapterIds(c, this.profile), j = { chapter: c, station: k };
    if (k === 'entdecken') this.run(new Explore(this, ids, j));
    else if (k === 'puzzle') this.startPuzzle(c.view, ids, c.name, j);
    else if (k === 'reise') this.startTrip(ids, j);
    else if (k === 'pruefen') this.startCheck(ids, j);
    else {
      // Finale: jedes Land einmal, bunt gemischt – zeigen, erkennen, Flagge, Hauptstadt
      const dirs: Direction[] = this.profile.stufe === 'entdecker' ? ['loc', 'name', 'f2c', 'loc', 'name', 'c2k'] : ['loc', 'c2k', 'f2c', 'name', 'k2c'];
      const cards = shuffled(ids).map((id, i) => this.cards.find(x => x.item.id === id && x.dir === dirs[i % dirs.length]) ?? this.cards.find(x => x.item.id === id && x.dir === 'name')!);
      this.replay(cards, { ...this.cfg, mode: 'auswahl', dirs: ['name'], regions: ['welt'], count: cards.length, special: undefined, journey: j });
      this.globe.flyTo(c.view[0], c.view[1], c.view[2] * this.stageScale, 1200);
    }
  }

  /** Etappen als Stecknadeln auf dem Globus */
  private stopMarkers(cur?: Chapter): PointMarker[] {
    const next = nextStep(this.profile)?.chapter;
    return CHAPTERS.map((c, i) => {
      const n = chapterDone(this.profile, c), here = c === (cur ?? next);
      return { id: 'stop-' + c.id, lon: c.view[0], lat: c.view[1], className: 'stop' + (n === 4 ? ' done' : n ? ' some' : '') + (here ? ' here' : ''),
        html: here ? `<span class="buddy">${mascotSvg(this.profile.companion, 'froh', this.profile.outfit)}</span>` : `<b>${n === 4 ? '✓' : i + 1}</b>`, title: `Etappe ${i + 1}: ${c.name}`, onClick: () => this.renderJourney(c) };
    });
  }

  private resetStage(): void {
    this.play = null;
    this.trueSize = null;
    this.suppressLabels = false;
    this.suppressCapitals = false;
    this.applyLayers();
    this.setHighlights([]);
    this.globe.setVectors([]);
    this.refreshOverlay();
  }

  private greeted = '';
  private begun = Date.now();
  private pauseHint = false;

  renderHome(): void {
    this.resetStage();
    this.globe.setMarkers(this.stopMarkers());
    const p = this.profile;
    const w = week(p);
    const due = dueCount(this.cards, { dirs: ['c2k', 'k2c', 'loc', 'name', 'f2c', 'c2f'], regions: ['welt'], maxDifficulty: 5, includeSpecial: p.settings.includeSpecial }, p.progress);
    let g = greeting(p, daysAway(p));
    if (this.greeted === p.id) g = { text: w.reached && w.count === w.goal ? 'Wochenziel erreicht! Alles Weitere ist einfach nur Spaß.' : 'Und jetzt? Such dir aus, worauf du Lust hast.', mood: 'ruhig' };
    if (!this.pauseHint && Date.now() - this.begun > 40 * 60_000) { this.pauseHint = true; g = { text: 'Wir sind schon eine ganze Weile unterwegs. Beine vertreten? Der Globus läuft nicht weg.', mood: 'schlaeft' }; }
    this.greeted = p.id;
    const n = nextStep(p);
    const at = n?.chapter.view ?? [10, 30, 1];
    this.globe.flyTo(at[0], Math.max(-12, Math.min(34, at[1])), 0.94 * this.stageScale, 1400);
    const stamps = stampCount(p, this.pack.items);
    const tile = (id: string, art: string, name: string, desc: string, go: () => void) => h('button', { class: 'tile t-' + id, onclick: go }, h('span', { class: 'art', html: ART[art] }), h('b', null, name), h('small', null, desc));
    this.showPanel(
      says(p, g.text, g.mood, 'hero'),
      n ? h('button', { class: 'journey', id: 'journeyBtn', onclick: () => this.startStation(n.chapter, n.station) },
        h('span', { class: 'j-top' }, h('small', null, `Weltreise, Etappe ${CHAPTERS.indexOf(n.chapter) + 1} von ${CHAPTERS.length}`), h('b', null, n.chapter.name)),
        h('span', { class: 'j-steps', 'aria-hidden': 'true' }, stationsOf(n.chapter).map(k => h('i', { class: p.journey[stationKey(n.chapter, k)] ? 'on' : k === n.station ? 'now' : '' }))),
        h('span', { class: 'j-go' }, chapterDone(p, n.chapter) ? 'Weiter: ' : 'Los geht’s: ', STATION_NAME[n.station], icon('arrow')))
        : h('div', { class: 'journey end' }, h('span', { class: 'j-top' }, h('small', null, 'Weltreise'), h('b', null, 'Du warst überall!')), h('span', { class: 'j-go' }, 'Jede Etappe lässt sich neu bereisen.')),
      h('div', { class: 'homelinks' },
        h('button', { class: 'link', id: 'journeyMap', onclick: () => this.renderJourney() }, 'Alle Etappen'),
        h('button', { class: 'weekbtn', onclick: () => this.renderCompanion(), title: 'Wochenziel ändern', 'aria-label': `Diese Woche ${w.count} von ${w.goal} Reisetagen` },
          h('span', { class: 'wk', 'aria-hidden': 'true' }, w.days.map((d, i) => h('i', { class: (d.done ? 'on' : '') + (d.today ? ' today' : '') }, 'MDMDFSS'[i]))), h('small', null, `${w.count} von ${w.goal} Tagen`))),
      h('h3', null, 'Ausprobieren'),
      h('div', { class: 'tiles' },
        tile('puzzle', 'puzzle', 'Puzzle', 'Länder an ihren Platz ziehen', () => this.renderPicker('puzzle')),
        tile('trip', 'trip', 'Länderreise', 'Von Nachbar zu Nachbar ans Ziel', () => this.renderPicker('trip')),
        tile('check', 'check', 'Stimmt das?', `${companion(p).name} braucht deine Hilfe`, () => this.renderPicker('check')),
        tile('hunt', 'hunt', 'Schatzsuche', 'Viele Lösungen, finde deine', () => this.startHunt()),
        tile('lab', 'lab', 'Weltlabor', 'Sonne, Waage, Tunnel, Flug', () => this.renderLab()),
        tile('size', 'size', 'Wahre Größe', 'Schieb Grönland zum Äquator', () => this.renderTrueSize())),
      h('h3', null, 'Üben und spielen'),
      h('div', { class: 'rows' },
        due ? h('button', { class: 'rowbtn', id: 'dueBtn', onclick: () => this.startPlay({ ...this.cfg, mode: 'auswahl', source: 'faellig', dirs: ['c2k', 'k2c', 'name', 'loc', 'f2c', 'c2f'], maxDifficulty: 5, regions: ['welt'], count: Math.min(due, 12) }) }, icon('refresh'), h('span', null, h('b', null, 'Auffrischen'), h('small', null, `${due} ${due === 1 ? 'Karte wartet' : 'Karten warten'} – kurz, bevor du sie vergisst`))) : null,
        this.dailyTile(),
        h('button', { class: 'rowbtn', id: 'practiceBtn', onclick: () => this.renderPractice() }, icon('cards'), h('span', null, h('b', null, 'Eigene Runde'), h('small', null, 'Quiz, Karten, Eintippen, Detektiv, Flugreise …'))),
        h('button', { class: 'rowbtn', id: 'duelBtn', onclick: () => this.renderDuelSetup() }, icon('users'), h('span', null, h('b', null, 'Duell'), h('small', null, 'Zu zweit an einem Gerät')))),
      h('h3', null, 'Deine Sammlung'),
      h('div', { class: 'coll' },
        h('button', { class: 'collbtn pass', id: 'passBtn', onclick: () => this.renderPass() }, h('b', null, String(stamps)), h('small', null, stamps === 1 ? 'Stempel im Reisepass' : 'Stempel im Reisepass')),
        h('button', { class: 'collbtn', id: 'badgeBtn', onclick: () => this.renderBadges() }, h('b', null, String(Object.keys(p.badges).length)), h('small', null, 'Abzeichen')),
        h('button', { class: 'collbtn', id: 'buddyBtn', onclick: () => this.renderCompanion() }, h('span', { class: 'mini', html: mascotSvg(p.companion, 'froh', p.outfit) }), h('small', null, companion(p).name))),
      h('button', { class: 'btn wide', id: 'daynightBtn', onclick: async () => { p.settings.daynight = !p.settings.daynight; await this.save(); this.applyLayers(); this.globe.request(); this.renderHome(); if (p.settings.daynight) this.toggleLayers(); } }, icon('sunrise'), p.settings.daynight ? ' Tag und Nacht ausschalten' : ' Wo ist gerade Nacht?'),
    );
  }

  // ---------- Weltreise ----------

  renderJourney(open?: Chapter): void {
    this.resetStage();
    const p = this.profile;
    const cur = open ?? nextStep(p)?.chapter ?? CHAPTERS[0];
    this.globe.setMarkers(this.stopMarkers(cur));
    this.globe.flyTo(cur.view[0], cur.view[1], Math.min(1.7, cur.view[2]) * this.stageScale, 1200);
    const ids = chapterIds(cur, p);
    this.setHighlights(ids.map(id => ({ ids: [this.items.get(id)!.geoId], outline: p.passport[id] ? '#0d7377' : '#f2664b', width: 2, quiet: true })));
    const DESC: Record<StationKind, string> = { entdecken: 'Länder antippen und kennenlernen', puzzle: 'Jedes Land an seinen Platz', pruefen: `${companion(p).name} helfen`, reise: 'Über Grenzen ans Ziel', finale: 'Zeig, was du schon kannst' };
    this.showPanel(this.panelHead('Weltreise', () => this.renderHome()),
      h('div', { class: 'stage-card' }, h('small', null, `Etappe ${CHAPTERS.indexOf(cur) + 1}`), h('h2', null, cur.name), h('p', null, cur.intro),
        h('div', { class: 'stations' }, stationsOf(cur).map((k, i) => { const d = p.journey[stationKey(cur, k)]; const now = !d && stationsOf(cur).findIndex(x => !p.journey[stationKey(cur, x)]) === i;
          return h('button', { class: 'station' + (d ? ' on' : now ? ' now' : ''), 'data-k': k, onclick: () => this.startStation(cur, k) }, h('i', null, d ? '✓' : String(i + 1)), h('span', null, h('b', null, STATION_NAME[k]), h('small', null, DESC[k]))); }))),
      h('h3', null, 'Alle Etappen'),
      h('ol', { class: 'trail' }, CHAPTERS.map(c => { const n = chapterDone(p, c); return h('li', { class: (n === 4 ? 'done' : n ? 'some' : '') + (c === cur ? ' cur' : '') }, h('button', { onclick: () => this.renderJourney(c) }, h('b', null, c.name), h('span', { class: 'j-steps', 'aria-label': `${n} von 4 Stationen` }, stationsOf(c).map(k => h('i', { class: p.journey[stationKey(c, k)] ? 'on' : '' }))))); })),
      h('p', { class: 'muted' }, 'Nichts ist gesperrt: Reise, wohin du willst.'));
  }

  /** Gegend für ein Mitmach-Spiel wählen */
  renderPicker(kind: 'puzzle' | 'trip' | 'check'): void {
    this.resetStage();
    this.globe.setMarkers([]);
    const p = this.profile;
    const T = { puzzle: ['Puzzle', 'Welche Gegend setzen wir zusammen?'], trip: ['Länderreise', 'Wo wollen wir über die Grenzen spazieren?'], check: ['Stimmt das?', 'Ich habe schon viel gelernt … glaube ich. Worüber reden wir?'] }[kind];
    const list = kind === 'trip' ? CHAPTERS.filter(c => c.third === 'reise') : CHAPTERS;
    const go = (c: Chapter) => { const ids = chapterIds(c, p); if (kind === 'puzzle') this.startPuzzle(c.view, ids, c.name); else if (kind === 'trip') this.startTrip(ids); else this.startCheck(ids); };
    this.showPanel(this.panelHead(T[0], () => this.renderHome()), says(p, T[1], 'froh'),
      h('button', { class: 'btn primary big wide', id: 'anyBtn', onclick: () => { if (kind === 'check') this.startCheck(this.pack.items.filter(i => i.status === 'un' && i.difficulty <= stufe(p.stufe).maxDifficulty).map(i => i.id)); else go(list[Math.floor(Math.random() * list.length)]); } }, kind === 'check' ? 'Über die ganze Welt' : 'Überrasch mich!'),
      h('div', { class: 'areas' }, list.map(c => h('button', { class: 'area', onmouseenter: () => this.globe.flyTo(c.view[0], c.view[1], Math.min(2.2, c.view[2]) * this.stageScale, 900), onclick: () => go(c) }, shape(this.items.get(c.ids[0])!.geoId, 48), h('span', null, c.name)))));
  }

  renderLab(): void {
    this.resetStage();
    this.globe.setMarkers([]);
    this.showPanel(this.panelHead('Weltlabor', () => this.renderHome()), says(this.profile, 'Hier darfst du an der Erde herumspielen. Erst raten, dann ausprobieren!', 'froh'),
      h('div', { class: 'rows' }, LABS.map(l => h('button', { class: 'rowbtn', 'data-lab': l.id, onclick: () => this.startLab(l.id) }, icon(l.icon), h('span', null, h('b', null, l.name), h('small', null, l.desc)), this.profile.stats.labs.includes(l.id) ? h('span', { class: 'tick', 'aria-label': 'schon gemacht' }, '✓') : null))));
  }

  // ---------- Reisepass ----------

  renderPass(): void {
    const p = this.profile;
    const regs = REGIONS.filter(r => !['welt', 'arktis', 'antarktis', 'nahost'].includes(r.id));
    const un = this.pack.items.filter(i => i.status === 'un');
    const used = new Set<string>();
    this.showPanel(this.panelHead('Reisepass', () => this.renderHome()),
      h('div', { class: 'passhead' }, h('span', { class: 'mini', html: mascotSvg(p.companion, 'froh', p.outfit) }), h('div', null, h('b', null, p.name), h('p', null, `${stampCount(p, this.pack.items)} von ${un.length} Ländern besucht`), h('p', null, `${p.days.length} ${p.days.length === 1 ? 'Reisetag' : 'Reisetage'}`))),
      h('p', { class: 'muted' }, 'Einen Stempel gibt es, wenn du ein Land besuchst, richtig einsetzt oder erkennst.'),
      ...regs.map(r => {
        const l = un.filter(i => i.regions.includes(r.id) && !used.has(i.id)).sort((a, b) => (p.passport[b.id] ? 1 : 0) - (p.passport[a.id] ? 1 : 0) || a.difficulty - b.difficulty || a.name.de.localeCompare(b.name.de, 'de'));
        l.forEach(i => used.add(i.id));
        const n = l.filter(i => p.passport[i.id]).length;
        return h('details', { class: 'passreg', open: n > 0 }, h('summary', null, h('b', null, r.name), h('span', null, `${n} / ${l.length}`)),
          h('div', { class: 'stamps' }, l.map((i, k) => h('button', { class: p.passport[i.id] ? 'stampi c' + (k % 4) : 'stampi off', title: i.name.de, onclick: () => this.renderInfo(i) }, shape(i.geoId, 48), h('small', null, i.name.de)))));
      }));
  }

  // ---------- Begleiter und Wochenziel ----------

  renderCompanion(): void {
    if (this.play) return;
    const p = this.profile, n = stampCount(p, this.pack.items), c = companion(p);
    const set = async (f: () => void) => { f(); await this.save(); this.renderCompanion(); };
    this.showPanel(this.panelHead('Dein Begleiter', () => this.renderHome()),
      h('div', { class: 'bigbuddy', html: mascotSvg(p.companion, 'froh', p.outfit) }),
      h('h2', { class: 'mid' }, c.name), h('p', { class: 'mid muted' }, `${c.tier}, ${c.art}`), h('p', { class: 'trivia' }, h('b', null, 'Echt wahr: '), c.fact),
      h('div', { class: 'buddies' }, COMPANIONS.map(x => h('button', { class: 'buddybtn' + (x.id === p.companion ? ' on' : ''), 'aria-pressed': String(x.id === p.companion), onclick: () => void set(() => (p.companion = x.id)) }, h('span', { html: mascotSvg(x.id) }), h('b', null, x.name)))),
      h('h3', null, 'Reisekleidung'),
      h('div', { class: 'outfits' }, h('button', { class: 'chipbtn' + (!p.outfit ? ' on' : ''), onclick: () => void set(() => (p.outfit = null)) }, 'Ohne'),
        OUTFITS.map(o => h('button', { class: 'chipbtn' + (p.outfit === o.id ? ' on' : ''), disabled: n < o.need, onclick: () => void set(() => (p.outfit = o.id)) }, o.name, n < o.need ? h('small', null, ` ab ${o.need} Stempeln`) : null))),
      h('h3', null, 'Dein Wochenziel'),
      h('p', null, 'An wie vielen Tagen in der Woche möchtest du reisen? Du bestimmst – und nichts geht verloren, wenn es mal nicht klappt.'),
      h('div', { class: 'goal', role: 'group', 'aria-label': 'Wochenziel' }, [1, 2, 3, 4, 5, 6, 7].map(d => h('button', { class: 'chipbtn' + (p.weekGoal === d ? ' on' : ''), 'aria-pressed': String(p.weekGoal === d), 'aria-label': `${d} ${d === 1 ? 'Tag' : 'Tage'}`, onclick: () => void set(() => (p.weekGoal = d)) }, String(d)))),
      h('p', { class: 'muted' }, `Bisher ${p.days.length} ${p.days.length === 1 ? 'Reisetag' : 'Reisetage'} insgesamt.`));
  }

  // ---------- Eigene Runde ----------

  renderPractice(): void {
    this.resetStage();
    this.globe.setMarkers(this.smallMarkers());
    const mode = MODES.find(m => m.id === this.cfg.mode)!;
    this.cfg.dirs = this.cfg.dirs.filter(d => mode.dirs.includes(d));
    if (!this.cfg.dirs.length) this.cfg.dirs = [mode.dirs[0]];
    const modeTiles = h('div', { class: 'modes', role: 'group', 'aria-label': 'Spielmodus' }, MODES.map(m =>
      h('button', { class: 'mode' + (m.id === this.cfg.mode ? ' on' : ''), 'data-mode': m.id, 'aria-pressed': String(m.id === this.cfg.mode), onclick: () => { this.cfg.mode = m.id; this.cfg.dirs = [m.dirs[0]]; this.renderPractice(); (this.panel.querySelector(`[data-mode="${m.id}"]`) as HTMLElement | null)?.focus(); } },
        icon(m.icon), h('b', null, m.name), h('small', null, m.desc))));

    const dirBox = h('div', { class: 'chips' }, mode.dirs.map(d => h('label', { class: 'chipcheck' },
      h('input', { type: 'checkbox', checked: this.cfg.dirs.includes(d), onchange: (e: Event) => {
        const on = (e.target as HTMLInputElement).checked;
        this.cfg.dirs = on ? [...new Set([...this.cfg.dirs, d])] : this.cfg.dirs.filter(x => x !== d);
        if (!this.cfg.dirs.length) { this.cfg.dirs = [d]; (e.target as HTMLInputElement).checked = true; }
        this.updateCount();
      } }), h('span', null, DIR_LABEL[d]))));

    const regBox = h('div', { class: 'chips' }, REGIONS.filter(r => r.id !== 'antarktis').map(r => h('label', { class: 'chipcheck' },
      h('input', { type: 'checkbox', checked: this.cfg.regions.includes(r.id), onchange: (e: Event) => {
        const on = (e.target as HTMLInputElement).checked;
        if (r.id === 'welt') this.cfg.regions = ['welt'];
        else {
          const rest = this.cfg.regions.filter(x => x !== 'welt' && x !== r.id);
          this.cfg.regions = on ? [...rest, r.id] : rest;
          if (!this.cfg.regions.length) this.cfg.regions = ['welt'];
          if (on) this.globe.flyTo(r.lon, r.lat, r.zoom, 1300);
        }
        this.renderPractice();
      } }), h('span', null, r.name))));

    const diffSel = h('select', { class: 'sel', 'aria-label': 'Schwierigkeit bis', onchange: (e: Event) => { this.cfg.maxDifficulty = +(e.target as HTMLSelectElement).value; this.updateCount(); } },
      [1, 2, 3, 4, 5].map(d => h('option', { value: d, selected: d === this.cfg.maxDifficulty }, ['nur sehr bekannte', 'bekannte', 'die meisten', 'fast alle', 'alle inkl. Kleinstaaten'][d - 1])));
    const srcSel = h('select', { class: 'sel', 'aria-label': 'Auswahl der Karten', onchange: (e: Event) => { this.cfg.source = (e.target as HTMLSelectElement).value as Source; this.updateCount(); } },
      ([['gemischt', 'Wiederholen + Neues'], ['faellig', 'Nur Wiederholen'], ['neu', 'Nur Neues'], ['zufall', 'Zufällig aus allen']] as const).map(([v, n]) => h('option', { value: v, selected: v === this.cfg.source }, n)));
    const countSel = h('select', { class: 'sel', 'aria-label': 'Anzahl Fragen', onchange: (e: Event) => { this.cfg.count = +(e.target as HTMLSelectElement).value; } },
      [5, 8, 10, 15, 20, 30, 50].map(n => h('option', { value: n, selected: n === this.cfg.count }, `${n} Fragen`)));

    this.showPanel(
      this.panelHead('Eigene Runde', () => this.renderHome()),
      modeTiles,
      mode.id === 'flug' || mode.id === 'detektiv' ? null : h('h3', null, 'Was wird gefragt?'), mode.id === 'flug' || mode.id === 'detektiv' ? null : dirBox,
      h('h3', null, 'Wo?'), regBox,
      h('div', { class: 'grid2' },
        h('label', null, h('span', { class: 'cap' }, 'Welche Länder'), diffSel),
        h('label', null, h('span', { class: 'cap' }, 'Auswahl'), srcSel),
        h('label', null, h('span', { class: 'cap' }, 'Länge'), countSel)),
      h('p', { class: 'muted small', id: 'poolInfo' }),
      h('button', { class: 'btn primary wide big', id: 'startBtn', onclick: () => this.startPlay(this.cfg) }, 'Los geht’s'),
      h('button', { class: 'btn wide', id: 'placeBtn', onclick: () => this.startPlay({ ...this.cfg, mode: 'auswahl', special: 'placement', count: 15 }) }, icon('compass'), this.profile.placed ? ' Einstufungstest wiederholen' : ' Einstufungstest: Was kannst du schon?'),
    );
    this.updateCount();
  }

  private dailyTile(): HTMLElement {
    const day = dayKey();
    const done = this.profile.daily[day];
    return done
      ? h('div', { class: 'rowbtn daily done' }, icon('trophy'), h('span', null, h('b', null, 'Tageschallenge geschafft'), h('small', null, `${done.score} von ${done.total} richtig`)), h('button', { class: 'btn small', onclick: () => this.showPanel(this.panelHead('Tageschallenge', () => this.renderHome()), this.dailyBoard(day)) }, 'Familie'))
      : h('button', { class: 'rowbtn daily', onclick: () => this.startPlay({ ...this.cfg, mode: 'auswahl', special: 'daily', count: 10 }) }, icon('trophy'), h('span', null, h('b', null, 'Tageschallenge'), h('small', null, '10 Fragen, heute für alle gleich')));
  }

  renderDuelSetup(): void {
    const others = this.profiles.filter(p => p.id !== this.profile.id);
    if (!others.length) {
      this.showPanel(this.panelHead('Duell', () => this.renderHome()), h('p', null, 'Für ein Duell braucht ihr zwei Profile. Lege zuerst ein zweites Profil an.'),
        h('button', { class: 'btn primary', onclick: () => this.renderOnboarding(true) }, icon('plus'), ' Neues Profil'));
      return;
    }
    let opp = others[0].id, count = 10;
    this.showPanel(this.panelHead('Duell', () => this.renderHome()),
      h('p', null, `${this.profile.name} spielt gegen:`),
      h('div', { class: 'chips' }, others.map((o, i) => h('label', { class: 'chipcheck' }, h('input', { type: 'radio', name: 'opp', checked: i === 0, onchange: () => (opp = o.id) }), h('span', null, o.name)))),
      h('label', null, h('span', { class: 'cap' }, 'Fragen insgesamt'), h('select', { class: 'sel', onchange: (e: Event) => (count = +(e.target as HTMLSelectElement).value) }, [6, 10, 16, 20].map(n => h('option', { value: n, selected: n === 10 }, String(n))))),
      h('p', { class: 'muted small' }, 'Ihr seid abwechselnd dran. Jeder bekommt Fragen passend zur eigenen Stufe – so haben Kinder gegen Erwachsene eine echte Chance. Gefragt wird nach den Abfragen und Regionen aus der Übersicht.'),
      h('button', { class: 'btn primary wide big', onclick: () => this.startPlay({ ...this.cfg, mode: 'auswahl', dirs: this.cfg.dirs.filter(d => d !== 'loc').length ? this.cfg.dirs.filter(d => d !== 'loc') : ['c2k'], special: 'duel', players: [this.profile.id, opp], count }) }, 'Duell starten'));
  }

  renderBadges(): void {
    const p = this.profile;
    this.showPanel(this.panelHead('Abzeichen', () => this.renderHome()),
      h('p', { class: 'muted' }, `${Object.keys(p.badges).length} von ${BADGES.length} gesammelt – nichts davon läuft ab.`),
      h('div', { class: 'badgegrid' }, BADGES.map(b => h('div', { class: 'badgecard' + (p.badges[b.id] ? ' on' : ''), title: b.desc },
        h('span', { class: 'bicon' }, b.icon), h('b', null, b.name), h('small', null, b.desc),
        p.badges[b.id] ? h('small', { class: 'muted' }, new Date(p.badges[b.id]).toLocaleDateString('de-DE')) : null))),
      h('h3', null, 'Statistik'),
      h('ul', { class: 'stats' },
        h('li', null, `Antworten: ${p.stats.answers}, davon richtig: ${p.stats.correct}`),
        h('li', null, `Runden: ${p.stats.rounds}, fehlerfrei: ${p.stats.perfectRounds}`),
        h('li', null, `Reisetage: ${p.days.length}`),
        h('li', null, `Puzzles: ${p.stats.puzzles}, Länderreisen: ${p.stats.trips}, Schätze: ${p.stats.quests}`),
        h('li', null, `Vulkane entdeckt: ${p.stats.volcanoes.length} von ${this.volcanoCount}`),
        h('li', null, `Wahrzeichen und Tiere entdeckt: ${p.stats.landmarks.length} von ${this.landmarkCount}`)));
  }

  // ---------- Wahre Größe ----------

  private trueSize: { item: PackItem; to: [number, number] } | null = null;

  renderTrueSize(item?: PackItem): void {
    const sorted = [...this.pack.items].sort((a, b) => a.name.de.localeCompare(b.name.de, 'de'));
    const it = item ?? this.trueSize?.item ?? this.grlItem();
    const grl = { id: 'GRL', name: { de: 'Grönland' } };
    const options = [grl, ...sorted];
    const start = (centroidOf(it.geoId) ?? [it.label[0], it.label[1]]) as [number, number];
    this.trueSize = { item: it, to: this.trueSize?.item === it ? this.trueSize.to : start };
    this.profile.stats.trueSize++;
    this.checkBadges();
    void this.save();
    const area = areaKm2(it.geoId);
    const sel = h('select', { class: 'sel', 'aria-label': 'Land wählen', onchange: (e: Event) => {
      const id = (e.target as HTMLSelectElement).value;
      const pick = this.pack.items.find(i => i.id === id) ?? this.grlItem();
      this.trueSize = null;
      this.renderTrueSize(pick);
    } }, options.map(o => h('option', { value: o.id, selected: o.id === it.id }, o.name.de)));
    const compare = (['DEU', 'FRA', 'USA', 'AUS', 'BRA', 'IND', 'CHN', 'RUS', 'COD'] as const).map(id => this.pack.items.find(i => i.id === id)).filter((x): x is PackItem => !!x && x.id !== it.id)
      .map(o => { const r = area / areaKm2(o.geoId); return r >= 1 ? `${fmtRatio(r)}× so groß wie ${nom(o)}` : `1/${fmtRatio(1 / r)} ${von(o)}`; });
    this.showPanel(this.panelHead('Wahre Größe', () => { this.trueSize = null; this.renderHome(); }),
      h('p', null, 'Auf flachen Karten (Mercator) sehen Länder nahe den Polen riesig aus. Schieb ein Land über den Globus und vergleiche seine echte Größe!'),
      h('label', null, h('span', { class: 'cap' }, 'Land'), sel),
      h('p', { class: 'big' }, h('b', null, `${it.name.de}: ${Math.round(area / 1000).toLocaleString('de-DE')} Tsd. km²`)),
      h('ul', { class: 'stats' }, compare.slice(0, 5).map(c => h('li', null, c))),
      h('p', { class: 'tip' }, icon('bulb'), ' Tippe irgendwo auf den Globus – das Land wandert dorthin. Probier Grönland am Äquator oder Russland über Afrika!'),
      h('button', { class: 'btn', onclick: () => { this.trueSize!.to = start; this.drawTrueSize(); } }, 'Zurück an den echten Ort'));
    this.globe.setMarkers([]);
    this.globe.setVectors([]);
    this.drawTrueSize();
  }

  private grlItem(): PackItem {
    return { id: 'GRL', geoId: 'GRL', type: 'country', name: { de: 'Grönland', en: 'Greenland' }, alt: [], capitals: [], status: 'territory', regions: ['nordamerika'], difficulty: 1, label: [-41, 74], facts: {} } as PackItem;
  }

  private drawTrueSize(): void {
    const t = this.trueSize;
    if (!t) return;
    const f = countryById(t.item.geoId);
    if (!f) return;
    const from = geoCentroid(f) as [number, number];
    const moved = rotateGeometry(f.geometry, from, t.to);
    this.setHighlights([
      { ids: [t.item.geoId], outline: '#12303b', width: 2, dash: true },
      { ids: [], geo: moved, color: '#ffc53d', outline: '#12303b', width: 3 },
    ]);
    this.globe.flyTo(t.to[0], t.to[1], Math.max(1.1, Math.min(this.globe.view.zoom, 2.2)), 700);
  }

  private updateCount(): void {
    const el = document.getElementById('poolInfo');
    if (!el) return;
    const f = this.filterFor(this.cfg);
    const pool = this.cards.filter(c => f.dirs.includes(c.dir) && (f.regions.includes('welt') || c.item.regions.some(r => f.regions.includes(r))) && Math.floor(c.difficulty) <= f.maxDifficulty && (f.includeSpecial || c.item.status === 'un'));
    const n = pickCards(this.cards, f, this.profile.progress, 9999, this.cfg.source).length;
    el.textContent = `${pool.length} Karten passen zur Auswahl${this.cfg.source !== 'zufall' && this.cfg.source !== 'gemischt' ? `, davon ${n} verfügbar` : ''}.`;
    const btn = document.getElementById('startBtn') as HTMLButtonElement | null;
    if (btn) btn.disabled = n === 0;
  }

  private nameIndex?: { country: Map<string, PackItem>; capital: Map<string, PackItem> };
  /** Wurde exakt der Name eines anderen Lands (bzw. dessen Hauptstadt) getippt? */
  exactOther(input: string, c: Card): PackItem | null {
    if (!this.nameIndex) {
      const country = new Map<string, PackItem>(), capital = new Map<string, PackItem>();
      for (const it of this.pack.items) {
        for (const n of [it.name.de, it.name.en, ...it.alt]) for (const f of normalizeForms(n)) if (!country.has(f)) country.set(f, it);
        for (const k of it.capitals) for (const n of [k.name.de, k.name.en, ...k.alt]) for (const f of normalizeForms(n)) if (!capital.has(f)) capital.set(f, it);
      }
      this.nameIndex = { country, capital };
    }
    const idx = c.dir === 'c2k' ? this.nameIndex.capital : this.nameIndex.country;
    const accepted = new Set(acceptedAnswers(c).flatMap(a => normalizeForms(a)));
    const forms = normalizeForms(input);
    if (forms.some(f => accepted.has(f))) return null;
    for (const f of forms) {
      const it = idx.get(f);
      if (it && it.id !== c.item.id) return it;
    }
    return null;
  }

  startPlay(cfg: PlayConfig): void {
    let cards: Card[] = [];
    if (cfg.special === 'daily') {
      if (this.profile.daily[dayKey()]) { this.toast('Die Tageschallenge hast du heute schon gespielt – morgen gibt es neue Fragen!'); return; }
      cards = dailyCards(this.cards, dayKey());
    } else if (cfg.special !== 'duel' && cfg.special !== 'placement' && cfg.mode !== 'flug') {
      const f = this.filterFor(cfg);
      cards = pickCards(this.cards, f, this.profile.progress, cfg.count, cfg.source);
      if (!cards.length) { this.toast('Keine passenden Karten – Filter erweitern.'); return; }
    }
    this.replay(cards, cfg);
  }

  replay(cards: Card[], cfg: PlayConfig): void {
    this.trueSize = null;
    this.globe.setVectors([]);
    this.play = new Play(this, cfg, cards);
    this.play.begin();
  }

  renderInfo(item: PackItem): void {
    this.globe.setVectors([]);
    const nb = neighborsSorted(item.geoId).map(g => this.byGeo.get(g)).filter((x): x is PackItem => !!x);
    this.setHighlights([{ ids: [item.geoId], color: '#ffc53d', outline: '#12303b' }]);
    this.globe.setMarkers([...this.smallMarkers(), ...this.capitalMarkers(item)]);
    this.flyToItem(item);
    const cs = this.cards.filter(c => c.item === item);
    this.showPanel(
      this.panelHead(item.name.de, () => this.renderHome()),
      item.status !== 'un' ? h('p', { class: 'badge special' }, STATUS_LABEL[item.status]) : null,
      h('dl', { class: 'facts' },
        h('dt', null, item.capitals.length > 1 ? 'Hauptstädte' : 'Hauptstadt'),
        h('dd', null, item.capitals.length ? item.capitals.map(c => c.name.de + (c.role ? ` (${c.role})` : '')).join(', ') : '–'),
        h('dt', null, 'Einwohner'), h('dd', null, `ca. ${fmtPop(item.facts.population)}${item.facts.populationYear ? ` (${item.facts.populationYear})` : ''}`),
        h('dt', null, 'Region'), h('dd', null, item.regions.map(r => REGION_NAME[r]).join(', ')),
        item.alt.length ? [h('dt', null, 'Auch'), h('dd', null, item.alt.slice(0, 4).join(', '))] : null,
        h('dt', null, 'Nachbarn'),
        h('dd', null, nb.length ? h('span', { class: 'links' }, nb.map(n => h('button', { class: 'link', onclick: () => this.renderInfo(n) }, n.name.de))) : 'keine Landgrenzen (Insel- oder Küstenstaat)')),
      item.note ? h('p', { class: 'note' }, icon('info'), ' ', item.note) : null,
      item.iso2 ? h('div', { class: 'infoflag', html: this.flagSvg(item.iso2), role: 'img', 'aria-label': `Flagge ${item.name.de}` }) : null,
      item.trivia?.length ? h('div', { class: 'trivia' }, h('b', null, 'Wusstest du?'), h('ul', null, item.trivia.map(t => h('li', null, t)))) : null,
      h('div', { class: 'btnrow' }, h('button', { class: 'btn small', onclick: () => this.renderTrueSize(item) }, icon('ruler'), ' Wahre Größe')),
      h('h3', null, 'Dein Stand'),
      h('ul', { class: 'mastery' }, cs.map(c => {
        const s = this.profile.progress[c.id];
        return h('li', null, h('span', null, DIR_LABEL[c.dir]), h('span', { class: 'boxes', 'aria-label': `Kasten ${s?.box ?? 0} von 5` }, [1, 2, 3, 4, 5].map(b => h('i', { class: (s?.box ?? 0) >= b ? 'on' : '' }))));
      })),
    );
  }

  renderSettings(): void {
    if (this.play) { this.toast('Einstellungen sind nach der Runde verfügbar.'); return; }
    if (!this.profile) { this.renderStartSettings(); return; }
    const p = this.profile;
    const s = p.settings;
    const set = async (patch: Partial<typeof s>) => { Object.assign(s, patch); await this.save(); this.useProfileSettings(); };
    const toggle = (k: 'sound' | 'effects' | 'includeSpecial' | 'timer' | 'speak' | 'buddy' | 'mapForSearch', label: string, hint?: string) =>
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s[k], onchange: (e: Event) => void set({ [k]: (e.target as HTMLInputElement).checked }) }), h('span', null, label, hint ? h('small', { class: 'muted block' }, hint) : null));
    this.showPanel(
      this.panelHead('Einstellungen', () => this.renderHome()),
      h('h3', null, 'Stufe'),
      h('div', { class: 'stufen' }, STUFEN.map(x => h('button', { class: 'stufe' + (x.id === p.stufe ? ' on' : ''), 'aria-pressed': String(x.id === p.stufe), onclick: async () => { p.stufe = x.id; p.history.push({ t: Date.now(), mode: 'stufe', total: 0, right: 0 }); await this.save(); this.useProfile(p); this.renderSettings(); } }, h('b', null, x.name), h('small', null, x.short)))),
      h('h3', null, 'Darstellung'),
      h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Design'), h('select', { class: 'sel', onchange: (e: Event) => void set({ theme: (e.target as HTMLSelectElement).value as any }) },
        ([['auto', 'wie System'], ['hell', 'hell'], ['dunkel', 'dunkel']] as const).map(([v, n]) => h('option', { value: v, selected: s.theme === v }, n)))),
      h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Farben Wissens-Globus'), h('select', { class: 'sel', onchange: (e: Event) => void set({ palette: (e.target as HTMLSelectElement).value as any }) },
        ([['standard', 'Standard'], ['farbenblind', 'farbenblind-sicher']] as const).map(([v, n]) => h('option', { value: v, selected: s.palette === v }, n)))),
      toggle('buddy', 'Begleiter zeigen', 'Aus = nur Text, ohne Figur'),
      toggle('sound', 'Klänge', 'Kurze Töne bei richtigen und falschen Antworten'),
      ...this.ambientControls(),
      toggle('effects', 'Animationen und Effekte', 'Aus = ruhiger Lernmodus ohne Kamerafahrten, Wolken, Wellen und Konfetti'),
      toggle('timer', 'Zeitlimit in der Stufe Weltmeister', 'Aus = ohne Zeitdruck, auch für Weltmeister'),
      toggle('speak', 'Fragen vorlesen', 'Nutzt die deutsche Stimme deines Geräts – praktisch für Leseanfänger'),
      toggle('mapForSearch', 'Suchaufgaben auf der flachen Karte', 'Bei der Schatzsuche ist die ganze Welt auf einen Blick zu sehen, ohne den Globus zu drehen'),
      h('h3', null, 'Inhalte'),
      toggle('includeSpecial', 'Sonderfälle einbeziehen', 'Kosovo, Taiwan, Palästinensische Gebiete, Vatikanstadt, Westsahara – auf der Karte gestrichelt markiert, mit Erklärung'),
      h('h3', null, 'Daten'),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn', onclick: () => this.exportAll() }, icon('download'), ' Sichern (Export)'),
        h('button', { class: 'btn', onclick: () => this.importFile() }, icon('upload'), ' Wiederherstellen (Import)')),
      h('p', { class: 'muted small' }, 'Alles bleibt auf diesem Gerät. Die Sicherung ist eine JSON-Datei mit allen Profilen.'),
      h('button', { class: 'btn ghost', onclick: () => this.renderAbout() }, icon('info'), ' Über ORBIS, Datenquellen & Lizenzen'),
    );
  }

  /** Einstellungen vor dem ersten Profil: nur was ohne Profil Sinn ergibt */
  private renderStartSettings(): void {
    this.showPanel(
      this.panelHead('Einstellungen', () => this.renderOnboarding()),
      h('h3', null, 'Darstellung'),
      h('label', { class: 'row' }, h('span', { class: 'cap' }, 'Design'), h('select', { class: 'sel', onchange: (e: Event) => { this.themePref = (e.target as HTMLSelectElement).value as any; this.applyTheme(); } },
        ([['auto', 'wie System'], ['hell', 'hell'], ['dunkel', 'dunkel']] as const).map(([v, n]) => h('option', { value: v, selected: this.themePref === v }, n)))),
      ...this.ambientControls(),
      h('h3', null, 'Daten'),
      h('p', { class: 'small' }, 'Schon auf einem anderen Gerät gespielt? Die Sicherung von dort hier einspielen:'),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => this.importFile() }, icon('upload'), ' Wiederherstellen (Import)')),
      h('p', { class: 'muted small' }, 'Alle weiteren Einstellungen gibt es, sobald ein Profil angelegt ist.'),
      h('button', { class: 'btn ghost', onclick: () => this.renderAbout() }, icon('info'), ' Über ORBIS, Datenquellen & Lizenzen'),
    );
  }

  private useProfileSettings(): void {
    const s = this.profile.settings;
    setSound(s.sound);
    document.body.classList.toggle('noeffects', !s.effects);
    document.body.classList.toggle('nobuddy', !s.buddy);
    this.globe.reducedMotion = !s.effects || this.reduce.matches;
    this.applyLayers();
    this.applyTheme();
    this.applyAmbient();
    this.renderLegend();
  }

  renderProfiles(): void {
    if (this.play) { this.toast('Profilwechsel nach der Runde.'); return; }
    if (!this.profile) { this.renderOnboarding(); return; }
    this.showPanel(
      this.panelHead('Spielerprofile', () => this.renderHome()),
      h('ul', { class: 'plist' }, this.profiles.map(p => {
        const lv = levelFromXp(p.xp);
        const learned = Object.values(p.progress).filter(s => s.box >= 3).length;
        return h('li', { class: p.id === this.profile.id ? 'on' : '' },
          h('button', { class: 'pbtn', onclick: () => this.useProfile(p) },
            h('span', { class: 'avatar', style: `background:${p.color}` }, p.name.slice(0, 1).toUpperCase()),
            h('span', null, h('b', null, p.name), h('small', { class: 'muted block' }, `${stufe(p.stufe).name} · Level ${lv.level} · ${learned} Karten sicher · ${p.days.length} Reisetage`))),
          h('button', { class: 'btn ghost small', onclick: () => this.renameProfile(p) }, 'Umbenennen'),
          this.profiles.length > 1 ? h('button', { class: 'btn ghost small danger', onclick: () => this.removeProfile(p) }, 'Löschen') : null);
      })),
      h('button', { class: 'btn primary', onclick: () => this.renderOnboarding(true) }, icon('plus'), ' Neues Profil'),
    );
  }

  private async renameProfile(p: Profile): Promise<void> {
    const name = await this.prompt('Neuer Name', p.name);
    if (!name) return;
    p.name = name.slice(0, 24);
    await saveProfile(p);
    this.updateChip();
    this.renderProfiles();
  }

  private async removeProfile(p: Profile): Promise<void> {
    if (!(await this.confirm(`Profil „${p.name}“ mit allem Fortschritt löschen?`, true))) return;
    await deleteProfile(p.id);
    this.profiles = this.profiles.filter(x => x.id !== p.id);
    if (this.profile.id === p.id) this.useProfile(this.profiles[0]);
    this.renderProfiles();
  }

  renderOnboarding(extra = false): void {
    let chosen: StufeId = 'entdecker';
    let mate: CompanionId = 'pip';
    if (!this.profile) this.refreshOverlay(); // erster Blick auf den Globus, auch mit gewählter Basiskarte
    const name = h('input', { class: 'inp', type: 'text', maxlength: 24, placeholder: 'Dein Name', 'aria-label': 'Name' });
    const cards = h('div', { class: 'stufen' }, STUFEN.map(x => h('button', { class: 'stufe' + (x.id === chosen ? ' on' : ''), 'aria-pressed': String(x.id === chosen), onclick: (e: Event) => {
      chosen = x.id;
      cards.querySelectorAll('.stufe').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
      (e.currentTarget as HTMLElement).classList.add('on');
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
    } }, h('b', null, x.name), h('small', null, x.short))));
    const hallo = h('p', { class: 'mid' }, COMPANIONS[0].hallo);
    const mates = h('div', { class: 'buddies' }, COMPANIONS.map(x => h('button', { class: 'buddybtn' + (x.id === mate ? ' on' : ''), 'aria-pressed': String(x.id === mate), onclick: (e: Event) => {
      mate = x.id;
      mates.querySelectorAll('.buddybtn').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
      (e.currentTarget as HTMLElement).classList.add('on');
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
      hallo.textContent = x.hallo;
    } }, h('span', { html: mascotSvg(x.id, 'froh') }), h('b', null, x.name), h('small', null, x.art))));
    let busy = false;
    const wantTest = h('input', { type: 'checkbox' }) as HTMLInputElement;
    const go = async () => {
      if (busy) return;
      busy = true;
      const p = createProfile((name as HTMLInputElement).value, chosen, this.profiles.length);
      p.companion = mate;
      if (!this.profile) { p.settings.theme = this.themePref; p.settings.ambient = this.ambientPref.on; p.settings.ambientVol = this.ambientPref.vol; }
      this.profiles.push(p);
      await saveProfile(p);
      this.useProfile(p);
      if (wantTest.checked) { this.startPlay({ ...this.cfg, mode: 'auswahl', special: 'placement', count: 15 }); return; }
    };
    this.showPanel(
      extra ? this.panelHead('Neues Profil', () => this.renderProfiles()) : h('div', { class: 'hello' }, h('h2', { class: 'title' }, 'Komm mit auf Weltreise!'), h('p', null, 'Wer soll dich begleiten?')),
      extra ? h('h3', null, 'Begleiter') : null, mates, hallo,
      h('h3', null, 'Wie heißt du?'), name,
      h('h3', null, 'Wie gut kennst du die Welt?'), cards,
      h('p', { class: 'muted small' }, 'Das lässt sich jederzeit ändern.'),
      h('label', { class: 'row' }, wantTest, h('span', null, 'Danach Einstufungstest machen', h('small', { class: 'muted block' }, '15 Fragen – wer schon viel weiß, startet weiter oben'))),
      h('button', { class: 'btn primary wide big cta', onclick: go }, 'Los geht’s'),
    );
    name.addEventListener('keydown', e => { if (e.key === 'Enter') void go(); });
    if (extra) setTimeout(() => name.focus(), 50);
  }

  renderAbout(): void {
    this.showPanel(
      this.panelHead('Über ORBIS', () => this.renderSettings()),
      h('p', null, h('b', null, `ORBIS ${VERSION}`), ' – Geografie lernen mit einem 3D-Globus. Läuft komplett offline; nichts verlässt dieses Gerät.'),
      h('h3', null, 'Datenquellen & Lizenzen'),
      h('ul', { class: 'src' },
        h('li', null, h('b', null, 'Natural Earth 5.1.2'), ' – Ländergrenzen (deutsche Sicht), Seen, Städte. Gemeinfrei (public domain). naturalearthdata.com'),
        h('li', null, h('b', null, 'Höhenrelief'), ' (Grundlage der physischen Karte): NASA-Höhendaten, bezogen über das Projekt three-globe (MIT). Gemeinfrei.'),
        h('li', null, h('b', null, 'NASA Blue Marble'), ' (Satellit) und ', h('b', null, 'NASA Black Marble / Earth at Night'), ' (Nachtlichter) – NASA Visible Earth, gemeinfrei.'),
        h('li', null, h('b', null, 'Staatennamen'), ': Auswärtiges Amt, Verzeichnis der Staatennamen für den amtlichen Gebrauch (Stand 28.07.2026).'),
        h('li', null, h('b', null, 'Flaggen'), ': flag-icons (MIT, github.com/lipis/flag-icons).'),
        h('li', null, h('b', null, '„Wusstest du?“-Fakten, Wahrzeichen und Tiere'), ': eigene Texte, gegen Quellen geprüft (Stand Oktober 2026).'),
        h('li', null, h('b', null, 'Sonnenstand'), ': Formeln nach NOAA Solar Calculator.'),
        h('li', null, h('b', null, 'Wolken und Wellen'), ' werden im Spiel bzw. in der Datenpipeline selbst erzeugt (Rauschen), keine fremden Bilddaten.'),
        h('li', null, h('b', null, 'Schriften'), ': Young Serif und Figtree (SIL Open Font License 1.1), eingebettet.'),
        h('li', null, h('b', null, 'Begleiter Pip, Nuri und Fips'), ' und alle Bilder der Spiele: eigene Zeichnungen für ORBIS. Tierfakten geprüft (Stand Dezember 2026).'),
        h('li', null, h('b', null, 'Programmbibliotheken'), ': three.js (MIT), d3-geo (ISC), topojson-client (ISC).')),
      h('h3', null, 'Umstrittene Gebiete'),
      h('p', { class: 'small' }, 'Grenzen folgen der deutschen Sicht in Natural Earth. Gebiete mit umstrittenem Status sind gekennzeichnet und werden im Info-Text kurz erklärt; über „Sonderfälle einbeziehen“ lassen sie sich in die Abfragen aufnehmen.'),
      h('p', { class: 'muted small' }, `Inhaltsstand Länderpaket: ${this.pack.version}.`),
    );
  }

  // ---------- Export / Import ----------

  private exportAll(): void {
    const blob = new Blob([exportJson(this.profiles)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `orbis-sicherung-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    this.toast('Sicherung gespeichert.');
  }

  private importFile(): void {
    const inp = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        const list = parseImport(await f.text());
        if (!(await this.confirm(`${list.length} Profil(e) importieren? Profile mit gleicher Kennung werden ersetzt.`))) return;
        for (const p of list) {
          await saveProfile(p);
          const i = this.profiles.findIndex(x => x.id === p.id);
          if (i >= 0) this.profiles[i] = p; else this.profiles.push(p);
        }
        this.useProfile(this.profiles.find(x => x.id === this.profile?.id) ?? this.profiles[0]);
        this.toast('Import abgeschlossen.');
      } catch (e) {
        this.toast('Import fehlgeschlagen: ' + (e as Error).message);
      }
    };
    inp.click();
  }

  // ---------- Dialoge, Meldungen ----------

  toast(msg: string): void {
    const t = document.getElementById('toast')!;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout((t as any)._h);
    (t as any)._h = setTimeout(() => t.classList.remove('show'), 4200);
  }

  confirm(msg: string, destructive = false): Promise<boolean> {
    return new Promise(res => {
      const dlg = h('dialog', { class: 'dlg' }, h('p', null, msg), h('div', { class: 'btnrow' },
        h('button', { class: 'btn', onclick: () => { dlg.close(); res(false); } }, 'Abbrechen'),
        h('button', { class: 'btn primary', onclick: () => { dlg.close(); res(true); } }, 'OK')));
      dlg.addEventListener('cancel', () => res(false));
      dlg.addEventListener('close', () => setTimeout(() => dlg.remove(), 0));
      document.body.appendChild(dlg);
      dlg.showModal();
      (dlg.querySelector(destructive ? '.btn:not(.primary)' : '.btn.primary') as HTMLElement).focus();
    });
  }

  prompt(msg: string, value = ''): Promise<string | null> {
    return new Promise(res => {
      const inp = h('input', { class: 'inp', value }) as HTMLInputElement;
      const done = (v: string | null) => { dlg.close(); res(v); };
      const dlg = h('dialog', { class: 'dlg' }, h('p', null, msg), inp, h('div', { class: 'btnrow' },
        h('button', { class: 'btn', onclick: () => done(null) }, 'Abbrechen'),
        h('button', { class: 'btn primary', onclick: () => done(inp.value.trim() || null) }, 'OK')));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value.trim() || null); });
      dlg.addEventListener('cancel', () => res(null));
      dlg.addEventListener('close', () => setTimeout(() => dlg.remove(), 0));
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  }

  confetti(): void {
    if (!this.profile.settings.effects || this.reduce.matches) return;
    const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
    const cols = ['#ffc53d', '#0d7377', '#f2664b', '#8fdbe0', '#c3b1c9'];
    for (let i = 0; i < 60; i++) box.append(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % 5]};animation-delay:${Math.random() * 0.5}s;transform:rotate(${Math.random() * 360}deg)` }));
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2600);
  }

  private onKey(e: KeyboardEvent): void {
    if (document.querySelector('dialog[open]')) return;
    if (!this.profile) { // vor dem ersten Profil nur Ansichtstasten
      const t0 = e.target as HTMLElement;
      if (t0.tagName === 'INPUT' || t0.tagName === 'SELECT' || t0.tagName === 'TEXTAREA') return;
      if (e.key === 'm' || e.key === 'M') { this.toggleFlat(); e.preventDefault(); }
      if (e.key === 'd' || e.key === 'D') { void this.toggleTheme(); e.preventDefault(); }
      return;
    }
    if (e.repeat && (e.key === 'Enter' || e.key === ' ' || /^[1-6]$/.test(e.key))) { e.preventDefault(); return; }
    const t = e.target as HTMLElement;
    const typing = t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA';
    if (this.play && this.play.onKey(e, typing)) return;
    if (typing) return;
    if (e.key === 'm' || e.key === 'M') { this.toggleFlat(); e.preventDefault(); }
    if (e.key === 'd' || e.key === 'D') { void this.toggleTheme(); e.preventDefault(); }
    if (e.key === 'Escape') { document.getElementById('layers')!.hidden = true; if (!this.play) this.renderHome(); }
  }
}

function fmtRatio(r: number): string {
  return r >= 10 ? Math.round(r).toLocaleString('de-DE') : r.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}
