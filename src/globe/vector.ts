// Vektor-Ebene über dem Globus (Canvas 2D): Umrisse, Routen, Puzzleteile – immer gestochen scharf und
// unabhängig vom Zoom gleich breit. Wird bei jedem Bild neu projiziert.
import type { Geometry, Position } from 'geojson';

export interface VecItem {
  geo: Geometry;
  stroke?: string;
  width?: number;
  dash?: number[];
  /** weicher Schein in dieser Farbe */
  glow?: string;
  /** Flächenfarbe (inkl. Deckkraft) */
  fill?: string;
  /** Schatten unter der Fläche (angehobenes Puzzleteil) */
  lift?: boolean;
}

/** liefert Bildschirmposition und ob der Punkt auf der sichtbaren Seite liegt */
export type Projector = (lon: number, lat: number, out: { x: number; y: number; v: boolean }) => void;

export class VectorLayer {
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private dpr = 1;
  private empty = true;
  constructor() { this.canvas.className = 'globe-vec'; this.canvas.setAttribute('aria-hidden', 'true'); }

  resize(w: number, h: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(h * this.dpr));
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
  }

  draw(items: VecItem[], project: Projector, flat: boolean): void {
    if (!items.length && this.empty) return;
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.empty = !items.length;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const jump = this.canvas.width / dpr * 0.4;
    for (const it of items) {
      const p = new Path2D(), fill = it.fill ? new Path2D() : null;
      const line = (pts: Position[], closed: boolean) => {
        const o = { x: 0, y: 0, v: false };
        let pen = false, px = 0, py = 0, plon = 0, any = false, broken = false;
        for (const q of pts) {
          project(q[0], q[1], o);
          if (!o.v) { pen = false; broken = true; continue; }
          // Naht an der Datumsgrenze nicht mitzeichnen
          const seam = Math.abs(q[0]) > 179.95 && Math.abs(plon) > 179.95;
          const far = flat && Math.abs(o.x - px) > jump;
          if (pen && !seam && !far) p.lineTo(o.x, o.y); else p.moveTo(o.x, o.y);
          if (fill && !(flat && far && any)) { if (any) fill.lineTo(o.x, o.y); else fill.moveTo(o.x, o.y); }
          pen = true; any = true; px = o.x; py = o.y; plon = q[0];
        }
        void py;
        if (closed && any && !broken && fill) fill.closePath();
      };
      const g = it.geo;
      if (g.type === 'Polygon') g.coordinates.forEach(r => line(r, true));
      else if (g.type === 'MultiPolygon') g.coordinates.forEach(poly => poly.forEach(r => line(r, true)));
      else if (g.type === 'LineString') line(g.coordinates, false);
      else if (g.type === 'MultiLineString') g.coordinates.forEach(l => line(l, false));
      if (fill) {
        if (it.lift) { ctx.save(); ctx.translate(3, 8); ctx.fillStyle = 'rgba(6, 30, 40, .28)'; ctx.fill(fill, 'evenodd'); ctx.restore(); }
        ctx.fillStyle = it.fill!;
        ctx.fill(fill, 'evenodd');
      }
      if (it.stroke) {
        const w = it.width ?? 2.5;
        ctx.setLineDash([]);
        if (it.glow) { ctx.strokeStyle = it.glow; ctx.globalAlpha = 0.35; ctx.lineWidth = w + 7; ctx.stroke(p); ctx.globalAlpha = 1; }
        ctx.setLineDash(it.dash ?? []);
        ctx.strokeStyle = it.stroke;
        ctx.lineWidth = w;
        ctx.stroke(p);
        ctx.setLineDash([]);
      }
    }
  }
}
