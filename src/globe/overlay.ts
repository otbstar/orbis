// Zeichnet die Länderflächen (politisch, Wissens-Globus, Hervorhebungen) in eine
// equirektangulare Canvas-Textur, die der Shader über die Basiskarte legt.
import { geoEquirectangular, geoPath } from 'd3-geo';
import { level, lakes } from './geo';

export const OW = 4096, OH = 2048;

export interface FillStyle { color: string; alpha: number }
export interface Highlight {
  ids: string[]; color?: string; outline?: string; dash?: boolean; /** Randbreite in Bildschirm-Pixeln */ width?: number;
  /** ohne weißen Schein */
  quiet?: boolean;
  /** zusätzliche freie Geometrie (z. B. verschobenes Land bei „Wahre Größe“, Flugroute) */
  geo?: GeoJSON.Geometry;
}

export interface OverlaySpec {
  /** Flächenfarbe je Land; undefined = transparent */
  fill: (id: string, mapColor: number) => FillStyle | undefined;
  lakes?: string;
}

export class Overlay {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private path: ReturnType<typeof geoPath>;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = OW;
    this.canvas.height = OH;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    const proj = geoEquirectangular().scale(OW / (2 * Math.PI)).translate([OW / 2, OH / 2]).precision(0.3);
    this.path = geoPath(proj, this.ctx);
  }

  draw(spec: OverlaySpec): void {
    const { ctx, path } = this;
    // Leinwand komplett zurücksetzen (clearRect allein greift bei beschleunigten Canvas nicht immer sofort)
    this.canvas.width = OW;
    ctx.clearRect(0, 0, OW, OH);
    const countries = level(1).countries;
    for (const f of countries) {
      const st = spec.fill(f.properties.id, f.properties.c);
      if (!st || st.alpha <= 0) continue;
      ctx.globalAlpha = st.alpha;
      ctx.fillStyle = st.color;
      ctx.beginPath();
      path(f);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (spec.lakes) {
      ctx.fillStyle = spec.lakes;
      ctx.beginPath();
      path(lakes() as any);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Hervorhebungen in eigener, kleinerer Textur – schnell neu zu zeichnen. */
export class HighlightLayer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private path: ReturnType<typeof geoPath>;
  private static W = 4096;
  private static H = 2048;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = HighlightLayer.W;
    this.canvas.height = HighlightLayer.H;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    const proj = geoEquirectangular().scale(HighlightLayer.W / (2 * Math.PI)).translate([HighlightLayer.W / 2, HighlightLayer.H / 2]).precision(0.3);
    this.path = geoPath(proj, this.ctx);
  }

  draw(highlights: Highlight[]): void {
    const { ctx, path } = this;
    this.canvas.width = HighlightLayer.W;
    ctx.clearRect(0, 0, HighlightLayer.W, HighlightLayer.H);
    const countries = level(1).countries;
    for (const h of highlights) {
      const set = new Set(h.ids);
      const shapes: any[] = countries.filter(f => set.has(f.properties.id));
      if (h.geo) shapes.push({ type: 'Feature', properties: {}, geometry: h.geo });
      for (const f of shapes) {
        const isLine = f.geometry.type === 'LineString' || f.geometry.type === 'MultiLineString';
        ctx.beginPath();
        path(f);
        // Fläche nur leicht getönt, damit Relief/Satellit durchscheinen. Der Rand kommt aus der Vektor-Ebene.
        if (h.color && !isLine) {
          ctx.globalAlpha = 0.32;
          ctx.fillStyle = h.color;
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Politische Standardfarben (Natural Earth MAPCOLOR7, 1..7) – gedämpft, gut unterscheidbar. */
export const POLITICAL = ['#eac477', '#a9c48a', '#e39a72', '#8fb6a6', '#cf8f8c', '#c3b1c9', '#f0dda2'];
export const POLITICAL_DARK = ['#a4854a', '#6d8a57', '#a0684a', '#547f74', '#905f60', '#7f7090', '#ada06b'];

/** Beherrschungsfarben 0 (unbekannt) .. 5 (sicher). */
export const MASTERY: Record<'standard' | 'farbenblind', string[]> = {
  // grau -> rot -> orange -> gelb -> grün -> gold
  standard: ['#9aa3ad', '#e0675c', '#ef9a4a', '#f2d04b', '#69b968', '#d4a017'],
  // CVD-sicher (Cividis/Viridis-nah): grau -> dunkelblau -> blau -> petrol -> grün-gelb -> gelb
  farbenblind: ['#9aa3ad', '#3b4a8c', '#3f7fbf', '#2aa198', '#a7c957', '#f6d32d'],
};
