// Geodaten: TopoJSON laden, Grenzen/Küsten als Linien, Nachbarn, Treffer-Test, Entfernungen.
import { feature, mesh, neighbors as topoNeighbors } from 'topojson-client';
import { geoArea, geoContains, geoDistance, geoEqualEarthRaw, geoCentroid, geoInterpolate, geoAzimuthalEqualArea, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, MultiLineString, Geometry, Position } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';
import lod0 from '../data/geo/countries-0.json';
import lod1 from '../data/geo/countries-1.json';
import lod2 from '../data/geo/countries-2.json';
import lakesTopo from '../data/geo/lakes.json';

export type CountryFeature = Feature<Geometry, { id: string; c: number }>;

const tops = [lod0, lod1, lod2] as unknown as Topology<{ countries: GeometryCollection<{ id: string; c: number }> }>[];

export const RAD = Math.PI / 180;

export interface GeoLevel {
  countries: CountryFeature[];
  borders: MultiLineString;   // Landgrenzen zwischen Staaten
  coasts: MultiLineString;    // Küstenlinien
}

const cache: (GeoLevel | undefined)[] = [];

export function level(i: 0 | 1 | 2): GeoLevel {
  if (!cache[i]) {
    const t = tops[i];
    const fc = feature(t, t.objects.countries) as unknown as FeatureCollection<Geometry, { id: string; c: number }>;
    cache[i] = {
      countries: fc.features.map(f => ({ ...f, properties: { id: String(f.id ?? (f.properties as any).id), c: (f.properties as any).c } })),
      borders: mesh(t, t.objects.countries, (a, b) => a !== b) as MultiLineString,
      coasts: mesh(t, t.objects.countries, (a, b) => a === b) as MultiLineString,
    };
  }
  return cache[i]!;
}

export function lakes(): FeatureCollection {
  const t = lakesTopo as unknown as Topology;
  return feature(t, t.objects.lakes) as unknown as FeatureCollection;
}

let nb: Map<string, string[]> | undefined;
/** Nachbarländer (gemeinsame Landgrenze), aus der mittleren Detailstufe. */
export function neighbors(): Map<string, string[]> {
  if (!nb) {
    const t = tops[1];
    const geoms = t.objects.countries.geometries;
    const list = topoNeighbors(geoms as any);
    nb = new Map(geoms.map((g, i) => [String((g.properties as any).id), list[i].map(j => String((geoms[j].properties as any).id))]));
    // sehr kurze Grenzen, die in den vereinfachten Daten fehlen (Kazungula; Vatikanstadt mitten in Rom; Israel–Syrien)
    for (const [a, b] of [['ZMB', 'BWA'], ['ITA', 'VAT'], ['ISR', 'SYR']]) for (const [x, y] of [[a, b], [b, a]]) { const l = nb.get(x); if (l && !l.includes(y)) l.push(y); }
  }
  return nb;
}

/** Nachbarn, Grenzen in Übersee (Französisch-Guayana) zuletzt */
export function neighborsSorted(id: string): string[] {
  const far = (x: string) => id === 'FRA' ? (x === 'BRA' || x === 'SUR' ? 1 : 0) : (id === 'BRA' || id === 'SUR') && x === 'FRA' ? 1 : 0;
  return [...(neighbors().get(id) ?? [])].sort((a, b) => far(a) - far(b));
}

const byIdCache = new Map<string, CountryFeature>();
export function countryById(id: string): CountryFeature | undefined {
  if (!byIdCache.size) for (const f of level(1).countries) byIdCache.set(f.properties.id, f);
  return byIdCache.get(id);
}

let hitList: { id: string; b: number[]; g: { type: 'Polygon'; coordinates: Position[][] } }[] | undefined;
/** Land an einer Koordinate (Grad). Erst grob (LOD 0), dann genau (LOD 1). */
export function countryAt(lon: number, lat: number): string | null {
  const p: [number, number] = [lon, lat];
  hitList ??= level(1).countries.flatMap(f => {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.map(c => {
      let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
      for (const [x, y] of c[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { id: f.properties.id, b: [x0 - 0.5, x1 + 0.5, y0 - 2.5, y1 + 2.5], g: { type: 'Polygon' as const, coordinates: c } };
    });
  });
  for (const { id, b, g } of hitList) if (lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3] && geoContains(g, p)) return id;
  return null;
}

/** Kleinste Entfernung (km) eines Punkts zu einem Land (0, wenn innerhalb). */
export function distanceToCountryKm(lon: number, lat: number, id: string): number {
  const f = countryById(id);
  if (!f) return Infinity;
  const p: [number, number] = [lon, lat];
  if (geoContains(f, p)) return 0;
  let best = Infinity;
  const visit = (ring: Position[]) => { for (const q of ring) best = Math.min(best, geoDistance(p, q as [number, number])); };
  const g = f.geometry;
  if (g.type === 'Polygon') g.coordinates.forEach(visit);
  else if (g.type === 'MultiPolygon') g.coordinates.forEach(poly => poly.forEach(visit));
  return best * 6371;
}

export function kmBetween(a: [number, number], b: [number, number]): number {
  return geoDistance(a, b) * 6371;
}

export function centroidOf(id: string): [number, number] | null {
  const f = countryById(id);
  return f ? (geoCentroid(f) as [number, number]) : null;
}

const bboxCache = new Map<string, number>();
/** Größte Ausdehnung in Grad (Datumsgrenze berücksichtigt) – zur Erkennung kleiner Staaten. */
export function bboxDegrees(id: string): number {
  const hit = bboxCache.get(id);
  if (hit !== undefined) return hit;
  const f = countryById(id);
  if (!f) return 0;
  let minX = 180, maxX = -180, minX2 = 360, maxX2 = 0, minY = 90, maxY = -90;
  const visit = (ring: Position[]) => {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      const x2 = x < 0 ? x + 360 : x;
      minX2 = Math.min(minX2, x2); maxX2 = Math.max(maxX2, x2);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  };
  const g = f.geometry;
  if (g.type === 'Polygon') g.coordinates.forEach(visit);
  else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(visit));
  const v = Math.max(Math.min(maxX - minX, maxX2 - minX2), maxY - minY);
  bboxCache.set(id, v);
  return v;
}

// ---- Projektionen (dieselben Formeln laufen im Shader) ----

/** Kugel: Länge/Breite (Grad) -> Einheitsvektor. Länge 0 zeigt nach +z, Norden nach +y. */
export function sphere(lon: number, lat: number, r = 1): [number, number, number] {
  const l = lon * RAD, p = lat * RAD;
  return [r * Math.cos(p) * Math.sin(l), r * Math.sin(p), r * Math.cos(p) * Math.cos(l)];
}

export function unsphere(x: number, y: number, z: number): [number, number] {
  const r = Math.hypot(x, y, z);
  return [Math.atan2(x, z) / RAD, Math.asin(y / r) / RAD];
}

const ee = geoEqualEarthRaw;
/** Equal-Earth-Karte (ohne Skalierung), x ∈ ±2.7, y ∈ ±1.32. */
export function equalEarth(lon: number, lat: number): [number, number] {
  const [x, y] = ee(lon * RAD, lat * RAD);
  return [x, y];
}

export function unEqualEarth(x: number, y: number): [number, number] | null {
  const inv = (ee as any).invert as (x: number, y: number) => [number, number];
  const [l, p] = inv(x, y);
  if (!isFinite(l) || !isFinite(p) || Math.abs(l) > Math.PI + 1e-6 || Math.abs(p) > Math.PI / 2 + 1e-6) return null;
  return [l / RAD, p / RAD];
}

/** Linienzug fein unterteilen (max. step Grad), damit er auf der Kugel nicht durch die Erde schneidet. */
export function densify(line: Position[], step = 1.5): Position[] {
  const out: Position[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, y0] = line[i], [x1, y1] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / step));
    for (let k = 0; k < n; k++) out.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
  }
  if (line.length) out.push(line[line.length - 1]);
  return out;
}

// ---- Zusatzwissen für Spiele: Küste, Fläche, Flugrouten ----

let coastSet: Set<string> | undefined;
/** Hat das Land eine Küste? (Bogen der Topologie, der nur zu diesem Land gehört) */
export function hasCoast(id: string): boolean {
  if (!coastSet) {
    const t = tops[1];
    const geoms = t.objects.countries.geometries as any[];
    const count = new Map<number, number>();
    const walk = (a: any, fn: (i: number) => void): void => { if (typeof a === 'number') fn(a < 0 ? ~a : a); else for (const x of a) walk(x, fn); };
    for (const g of geoms) if (g.arcs) walk(g.arcs, i => count.set(i, (count.get(i) ?? 0) + 1));
    coastSet = new Set();
    for (const g of geoms) {
      let coast = false;
      if (g.arcs) walk(g.arcs, i => { if (count.get(i) === 1) coast = true; });
      if (coast) coastSet.add(String(g.properties.id));
    }
  }
  // Kaspisches Meer und Aralsee sind Binnenseen; Vatikanstadt liegt mitten in Rom
  if (['KAZ', 'AZE', 'TKM', 'UZB', 'VAT', 'SDS'].includes(id)) return false;
  return coastSet.has(id);
}

/** Amtliche Flächen (km²), wo die vereinfachte Geometrie zu ungenau ist: Klein- und Inselstaaten, unklare Wüstengrenzen */
const AREA: Record<string, number> = {
  AND: 468, ATG: 442, BHS: 13943, BHR: 765, BGD: 147570, BRB: 430, CPV: 4033, DJI: 23200, ECU: 276841, FJI: 18272, GRD: 344, GNB: 36125, YEM: 527968, KIR: 811, COM: 1862, HRV: 56594,
  LBR: 111369, LBY: 1759540, LIE: 160, MDV: 300, MLT: 316, MHL: 181, MUS: 2040, FSM: 702, MCO: 2.02, NRU: 21, NLD: 41850, NER: 1267000, PLW: 459, PHL: 342353, SLB: 28896, WSM: 2842, SMR: 61,
  SAU: 2149690, SYC: 452, SGP: 710, KNA: 261, LCA: 616, VCT: 389, SUR: 163820, TON: 747, TTO: 5130, TUV: 26, VUT: 12189, ARE: 83600, VAT: 0.44, URY: 176215,
};
/** Fläche in km² (amtlich oder sphärisch aus LOD 1). */
export function areaKm2(id: string): number {
  if (AREA[id]) return AREA[id];
  const f = countryById(id);
  return f ? geoArea(f) * 6371 * 6371 : 0;
}

/** nur die Punkte einer Großkreis-Route */
export function routePoints(a: [number, number], b: [number, number], n = 120): [number, number][] {
  const ip = geoInterpolate(a, b);
  return Array.from({ length: n + 1 }, (_, i) => ip(i / n) as [number, number]);
}

/** Großkreis-Route mit n Punkten und den überflogenen Ländern (in Reihenfolge). */
export function flightRoute(a: [number, number], b: [number, number], n = 240): { points: [number, number][]; crossed: string[] } {
  const ip = geoInterpolate(a, b);
  // dicht abtasten (~10 km), damit auch schmale Länder erkannt werden; für die Anzeige reichen n Punkte
  const dense = Math.max(n, Math.ceil(geoDistance(a, b) * 6371 / 10));
  const crossedDense: string[] = [];
  for (let i = 0; i <= dense; i++) {
    const q = ip(i / dense) as [number, number];
    const c = countryAt(q[0], q[1]);
    if (c && !crossedDense.includes(c)) crossedDense.push(c);
  }
  const points: [number, number][] = [];
  const crossed: string[] = [];
  for (let i = 0; i <= n; i++) {
    const p = ip(i / n) as [number, number];
    points.push(p);
  }
  crossed.push(...crossedDense);
  return { points, crossed };
}

/** Geometrie auf der Kugel so drehen, dass Punkt `from` auf `to` landet (Fläche bleibt gleich). */
export function rotateGeometry(g: Geometry, from: [number, number], to: [number, number]): Geometry {
  const a = sphere(from[0], from[1]), b = sphere(to[0], to[1]);
  let k: [number, number, number] = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sin = Math.hypot(...k), cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (sin < 1e-9) return g;
  k = [k[0] / sin, k[1] / sin, k[2] / sin];
  const rot = (p: Position): Position => {
    const v = sphere(p[0], p[1]);
    const kv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    const c: [number, number, number] = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
    const r = [0, 1, 2].map(i => v[i] * cos + c[i] * sin + k[i] * kv * (1 - cos)) as [number, number, number];
    return unsphere(r[0], r[1], r[2]);
  };
  const ring = (r: Position[]) => r.map(rot);
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(ring) };
  if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates.map(p => p.map(ring)) };
  return g;
}

// ---- 0.3: Formen für Puzzle, Reisepass und Waage ----

const ARCHIPEL = new Set(['IDN', 'MYS', 'NZL', 'PHL', 'JPN', 'PNG', 'SLB', 'VUT', 'FJI', 'BHS', 'GRC', 'DNK', 'TON', 'WSM', 'TLS']);
const mainCache = new Map<string, Geometry>();
/** Hauptteil eines Landes: größte Fläche plus nahe Teile (ohne weit entfernte Überseegebiete). */
export function mainShape(id: string): Geometry | null {
  const hit = mainCache.get(id);
  if (hit) return hit;
  const f = countryById(id);
  if (!f) return null;
  let g = f.geometry;
  if (g.type === 'MultiPolygon') {
    const parts = g.coordinates.map(c => ({ c, a: geoArea({ type: 'Polygon', coordinates: c }), m: geoCentroid({ type: 'Polygon', coordinates: c }) as [number, number] })).sort((x, y) => y.a - x.a);
    // Inselstaaten vollständig zeigen, sonst Überseegebiete weglassen
    const reach = (ARCHIPEL.has(id) ? 27 : Math.max(6, Math.sqrt(parts[0].a) / RAD * 1.1)) * RAD;
    g = { type: 'MultiPolygon', coordinates: parts.filter(p => geoDistance(p.m, parts[0].m) < reach && p.a > parts[0].a * 0.0015).map(p => p.c) };
  }
  mainCache.set(id, g);
  return g;
}

export function mainCentroid(id: string): [number, number] {
  const g = mainShape(id);
  return g ? geoCentroid(g as any) as [number, number] : [0, 0];
}

/** Radius (km) eines flächengleichen Kreises – Maß für die Größe eines Puzzleteils */
export function radiusKm(id: string): number { const g = mainShape(id); return g ? Math.sqrt(geoArea(g as any) / Math.PI) * 6371 : 0; }

const pathCache = new Map<string, string>();
/** Umriss als SVG-Pfad (flächentreu, eingepasst in size x size) */
export function silhouette(id: string, size = 64): string {
  const k = id + size;
  const hit = pathCache.get(k);
  if (hit !== undefined) return hit;
  const g = mainShape(id);
  if (!g) return '';
  const [lon, lat] = geoCentroid(g as any);
  const proj = geoAzimuthalEqualArea().rotate([-lon, -lat]).clipAngle(90).precision(0.5).fitExtent([[2, 2], [size - 2, size - 2]], { type: 'Feature', properties: {}, geometry: g } as any);
  const d = (geoPath(proj).digits(1)({ type: 'Feature', properties: {}, geometry: g } as any)) ?? '';
  pathCache.set(k, d);
  return d;
}

const spanCache = new Map<string, [number, number][]>();
/** Breitengrad-Spannen der einzelnen Landflächen (für Äquator, Polarkreis) */
export function latSpans(id: string): [number, number][] {
  const hit = spanCache.get(id);
  if (hit) return hit;
  const g = countryById(id)?.geometry;
  const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
  const out = polys.map(p => { let a = 90, b = -90; for (const q of p[0]) { a = Math.min(a, q[1]); b = Math.max(b, q[1]); } return [a, b] as [number, number]; });
  spanCache.set(id, out);
  return out;
}
