// WebGL-Globus mit Three.js. Eine Gitter-Geometrie in Länge/Breite wird im Vertex-Shader
// wahlweise auf die Kugel oder die Equal-Earth-Karte projiziert (uMorph 0..1). Linien
// (Grenzen, Küsten, Gradnetz) nutzen dieselbe Projektion. Punkte/Beschriftungen liegen als
// DOM-Ebene darüber.
import * as THREE from 'three';
import { densify, equalEarth, level, sphere, unEqualEarth, unsphere, RAD, countryAt } from './geo';
import { Overlay, HighlightLayer, type OverlaySpec, type Highlight } from './overlay';
import type { MultiLineString } from 'geojson';
import { VectorLayer, type VecItem } from './vector';
import { cloudMaterial } from './effects';
import { subsolarPoint } from './sun';
import waterUrl from '../data/tex/wasser.png';
import cloudUrl from '../data/tex/wolken.webp';

const PROJ_GLSL = /* glsl */ `
  uniform float uMorph;
  const float A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796;
  const float EM = 0.8660254037844386;
  vec3 projSphere(vec2 ll, float r) {
    float cp = cos(ll.y);
    return r * vec3(cp * sin(ll.x), sin(ll.y), cp * cos(ll.x));
  }
  vec3 projFlat(vec2 ll, float z) {
    float th = asin(EM * sin(ll.y));
    float t2 = th * th, t6 = t2 * t2 * t2;
    float x = ll.x * cos(th) / (EM * (A1 + 3.0 * A2 * t2 + t6 * (7.0 * A3 + 9.0 * A4 * t2)));
    float y = th * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
    return vec3(x, y, z);
  }
  vec3 proj(vec2 ll, float lift) {
    // sanfter Übergang: erst etwas „aufblasen“, dann glätten (wirkt wie ein Abrollen)
    float m = smoothstep(0.0, 1.0, uMorph);
    return mix(projSphere(ll, 1.0 + lift), projFlat(ll, lift * 1.5), m);
  }
`;

const SURFACE_VS = /* glsl */ `
  attribute vec2 lonlat;
  varying vec2 vUv;
  varying vec3 vN;
  ${PROJ_GLSL}
  void main() {
    vUv = vec2((lonlat.x + 3.14159265) / 6.2831853, (lonlat.y + 1.5707963) / 3.14159265);
    vN = normalize(mix(projSphere(lonlat, 1.0), vec3(0.0, 0.0, 1.0), uMorph));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(proj(lonlat, 0.0), 1.0);
  }
`;

const SURFACE_FS = /* glsl */ `
  uniform sampler2D uBase;
  uniform sampler2D uOverlay;
  uniform sampler2D uHigh;
  uniform float uUseBase;
  uniform vec3 uOcean;
  uniform vec3 uLight;
  uniform float uMorph;
  uniform float uShade;
  uniform sampler2D uWater;
  uniform float uTime;
  uniform float uWaves;
  uniform float uWaveScale;
  uniform vec3 uSun;
  uniform float uDayNight;
  uniform sampler2D uNightTex;
  uniform sampler2D uRelief;
  uniform float uUseRelief;
  varying vec2 vUv;
  varying vec3 vN;
  void main() {
    vec3 base = mix(uOcean, texture2D(uBase, vUv).rgb, uUseBase);
    vec4 ov = texture2D(uOverlay, vUv);
    // Canvas-Texturen sind vormultipliziert (keine dunklen Ränder beim Filtern)
    if (uUseRelief > 0.0) {
      // Atlas-Anmutung: Schummerung des Reliefs scheint durch die Länderfarben
      vec2 px = vec2(1.0 / 4096.0, 1.0 / 2048.0) * 1.5;
      vec3 k = vec3(0.3, 0.5, 0.2);
      float a = dot(texture2D(uRelief, vUv + vec2(-px.x, px.y)).rgb, k), b = dot(texture2D(uRelief, vUv + vec2(px.x, -px.y)).rgb, k);
      float m = dot(texture2D(uRelief, vUv).rgb, k);
      float s = clamp((m - 0.62) * 0.35 + (a - b) * 0.9, -0.2, 0.16) * uUseRelief;
      ov.rgb *= 1.0 + s * ov.a;
      base *= 0.9 + 0.22 * smoothstep(0.25, 0.75, m);
    }
    vec3 col = base * (1.0 - ov.a) + ov.rgb;
    vec4 hi = texture2D(uHigh, vUv);
    col = col * (1.0 - hi.a) + hi.rgb;
    // Wellen: wandernde Lichtreflexe auf dem Wasser
    if (uWaves > 0.0) {
      float w = smoothstep(0.55, 0.95, texture2D(uWater, vUv).r);
      float lat = (vUv.y - 0.5) * 3.14159;
      vec2 p = vec2((vUv.x - 0.5) * 6.2832 * cos(lat), lat) * uWaveScale;
      float n1 = sin(p.x * 1.0 + uTime * 0.9 + sin(p.y * 0.8 + uTime * 0.5) * 1.8);
      float n2 = sin(p.y * 1.3 - uTime * 0.7 + sin(p.x * 0.6 - uTime * 0.4) * 1.6);
      float n3 = sin((p.x + p.y) * 0.45 + uTime * 0.35);
      float r = n1 * n2;
      float glint = smoothstep(0.6, 0.97, r) * (0.6 + 0.4 * n3);
      col += w * uWaves * (glint * 0.10 + r * 0.018 + n3 * 0.012) * vec3(0.92, 0.97, 1.0);
    }
    float l = max(dot(normalize(vN), normalize(uLight)), 0.0);
    float shade = mix(0.62 + 0.48 * l, 1.0, uMorph);
    col *= mix(1.0, shade, uShade);
    // Tag und Nacht: Nachtseite dunkel mit Stadtlichtern, Dämmerungssaum
    if (uDayNight > 0.0) {
      float lo = vUv.x * 6.2831853 - 3.14159265, la = (vUv.y - 0.5) * 3.14159265;
      vec3 n = vec3(cos(la) * sin(lo), sin(la), cos(la) * cos(lo));
      float d = dot(n, normalize(uSun));
      float night = 1.0 - smoothstep(-0.12, 0.06, d);
      vec3 lights = texture2D(uNightTex, vUv).rgb;
      vec3 nightCol = col * 0.22 + lights * 1.35;
      float dusk = exp(-pow(d / 0.07, 2.0));
      col = mix(col, nightCol, night * uDayNight) + vec3(0.28, 0.1, 0.02) * dusk * 0.35 * uDayNight;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const LINE_VS = /* glsl */ `
  attribute vec2 lonlat;
  attribute vec3 color;
  uniform float uLift;
  varying vec3 vColor;
  ${PROJ_GLSL}
  void main() {
    vColor = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(proj(lonlat, uLift), 1.0);
  }
`;
const LINE_FS = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, uOpacity); }
`;

const ATMO_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const ATMO_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying vec3 vN; varying vec3 vV;
  void main() {
    // am Erdrand hell, nach außen weich auf null
    float f = clamp(abs(dot(vN, vV)) / 0.52, 0.0, 1.0);
    gl_FragColor = vec4(uColor, f * f * f * uOpacity);
  }
`;

export type BaseLayer = 'politisch' | 'physisch' | 'satellit' | 'nacht' | 'wissen';

export interface ViewState { lon: number; lat: number; zoom: number }

export interface PointMarker {
  id: string;
  lon: number;
  lat: number;
  className: string;
  html?: string;
  title?: string;
  /** Mindest-Zoom für die Anzeige */
  minZoom?: number;
  onClick?: () => void;
}

export interface LabelSpec { id: string; text: string; lon: number; lat: number; rank: number; kind: 'country' | 'capital' }

export interface LayerOptions { borders: boolean; graticule: boolean; labels: boolean; capitals: boolean }

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function lerpLon(a: number, b: number, t: number) {
  let d = ((b - a + 540) % 360) - 180;
  return ((a + d * t + 540) % 360) - 180;
}
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export class GlobeView {
  readonly el: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.001, 100);
  private surface: THREE.Mesh;
  private surfMat: THREE.ShaderMaterial;
  private lineMat: THREE.ShaderMaterial;
  private gratMat: THREE.ShaderMaterial;
  private atmo: THREE.Mesh;
  private borderLines: (THREE.LineSegments | undefined)[] = [];
  private coastLines: (THREE.LineSegments | undefined)[] = [];
  private grat: THREE.LineSegments;
  private overlay = new Overlay();
  private overlayTex: THREE.CanvasTexture;
  private high = new HighlightLayer();
  private highTex: THREE.CanvasTexture;
  private overlayKey = '';
  private vec = new VectorLayer();
  private outlines: Highlight[] = [];
  /** freie Vektor-Elemente (Routen, Puzzleteile) */
  private extra: VecItem[] = [];
  /** Doppelklick-Zoom erlauben (in Runden aus, damit kein Klick doppelt zählt) */
  allowDblZoom = true;
  /** Fadenkreuz in der Mitte (Tastatur-Auswahl in „Wo liegt …?“) */
  private cross: HTMLElement;
  private textures: Partial<Record<BaseLayer, THREE.Texture>> = {};
  private texUrls: Partial<Record<BaseLayer, string>>;
  private domLayer: HTMLElement;
  private labelEls = new Map<string, HTMLElement>();
  private markerEls = new Map<string, { el: HTMLElement; m: PointMarker }>();
  private labels: LabelSpec[] = [];
  private dirty = true;
  private anim: { from: ViewState; to: ViewState; t0: number; ms: number } | null = null;
  private morphAnim: { from: number; to: number; t0: number; ms: number } | null = null;
  private morph = 0;
  private lod = -1;
  private dark = false;
  private base: BaseLayer = 'politisch';
  private velocity = { lon: 0, lat: 0 };
  readonly view: ViewState = { lon: 10, lat: 30, zoom: 1 };
  layers: LayerOptions = { borders: true, graticule: false, labels: true, capitals: false };
  onCountryClick: (id: string | null, lon: number, lat: number) => void = () => {};
  onViewChange: () => void = () => {};
  reducedMotion = false;
  /** Effekte: Wolken, Wellen, langsames Drehen im Leerlauf */
  fx = { clouds: true, waves: true, idleSpin: true, cloudDim: false };
  private clouds!: THREE.Mesh;
  private cloudMat!: THREE.ShaderMaterial;
  private lastInput = performance.now();
  private lastFx = 0;
  private decor: PointMarker[] = [];
  /** Tag/Nacht: Zeitpunkt (null = live) */
  dayNight = { on: false, offsetHours: 0 };
  private sunEl: HTMLElement;
  private plane: { el: HTMLElement; pts: [number, number][]; t0: number; ms: number; done?: () => void } | null = null;
  private lastMarkers: PointMarker[] = [];

  constructor(el: HTMLElement, texUrls: Partial<Record<BaseLayer, string>>) {
    this.el = el;
    this.texUrls = texUrls;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.className = 'globe-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Globus – mit Maus oder Finger drehen, Mausrad oder Pinch zum Zoomen');
    this.renderer.domElement.setAttribute('role', 'img');
    el.appendChild(this.renderer.domElement);
    el.appendChild(this.vec.canvas);
    this.domLayer = document.createElement('div');
    this.domLayer.className = 'globe-dom';
    el.appendChild(this.domLayer);

    this.overlayTex = new THREE.CanvasTexture(this.overlay.canvas);
    this.overlayTex.colorSpace = THREE.NoColorSpace;
    this.overlayTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.overlayTex.generateMipmaps = true;
    this.overlayTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.highTex = new THREE.CanvasTexture(this.high.canvas);
    this.highTex.colorSpace = THREE.NoColorSpace;
    this.highTex.premultiplyAlpha = true;
    this.highTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.overlayTex.premultiplyAlpha = true;
    this.sunEl = document.createElement('div');
    this.sunEl.className = 'mk sun';
    this.sunEl.title = 'Hier steht die Sonne gerade senkrecht (Mittag)';
    this.sunEl.style.display = 'none';
    this.cross = document.createElement('div');
    this.cross.className = 'crosshair';
    this.cross.hidden = true;
    el.appendChild(this.cross);
    queueMicrotask(() => this.domLayer.appendChild(this.sunEl));

    const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    placeholder.needsUpdate = true;
    this.surfMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VS,
      fragmentShader: SURFACE_FS,
      uniforms: {
        uMorph: { value: 0 },
        uBase: { value: placeholder },
        uOverlay: { value: this.overlayTex },
        uHigh: { value: this.highTex },
        uUseBase: { value: 0 },
        uOcean: { value: new THREE.Color('#7dbcc6') },
        uLight: { value: new THREE.Vector3(-0.6, 0.6, 1) },
        uShade: { value: 1 },
        uWater: { value: new THREE.TextureLoader().load(waterUrl, () => this.request()) },
        uTime: { value: 0 },
        uWaves: { value: 0 },
        uWaveScale: { value: 100 },
        uSun: { value: new THREE.Vector3(0, 0, 1) },
        uDayNight: { value: 0 },
        uNightTex: { value: placeholder },
        uRelief: { value: placeholder },
        uUseRelief: { value: 0 },
      },
    });
    this.surface = new THREE.Mesh(this.buildGrid(360, 180), this.surfMat);
    this.surface.frustumCulled = false;
    this.scene.add(this.surface);

    this.lineMat = new THREE.ShaderMaterial({
      vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false,
      uniforms: { uMorph: { value: 0 }, uLift: { value: 0.0015 }, uOpacity: { value: 0.9 } },
    });
    this.gratMat = this.lineMat.clone();
    this.gratMat.uniforms.uOpacity.value = 0.55;
    this.gratMat.uniforms.uLift.value = 0.001;
    this.grat = this.buildGraticule();
    this.grat.visible = false;
    this.scene.add(this.grat);

    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VS, fragmentShader: ATMO_FS, transparent: true, side: THREE.BackSide, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#6fb7ff') }, uOpacity: { value: 0.9 } },
    });
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(1.15, 160, 80), atmoMat);
    this.scene.add(this.atmo);

    const cloudTex = new THREE.TextureLoader().load(cloudUrl, () => this.request());
    cloudTex.colorSpace = THREE.NoColorSpace;
    cloudTex.wrapS = THREE.RepeatWrapping;
    cloudTex.anisotropy = 4;
    this.cloudMat = cloudMaterial(PROJ_GLSL, cloudTex);
    this.clouds = new THREE.Mesh(this.buildGrid(180, 90), this.cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 5;
    this.scene.add(this.clouds);

    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.loop();
  }

  // ---------- Geometrie ----------

  private buildGrid(nx: number, ny: number): THREE.BufferGeometry {
    const ll = new Float32Array((nx + 1) * (ny + 1) * 2);
    let k = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      ll[k++] = -Math.PI + (i / nx) * 2 * Math.PI;
      ll[k++] = -Math.PI / 2 + (j / ny) * Math.PI;
    }
    const idx: number[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('lonlat', new THREE.BufferAttribute(ll, 2));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nx + 1) * (ny + 1) * 3), 3));
    g.setIndex(idx);
    return g;
  }

  private lineGeometry(lines: number[][][], colorOf: (i: number) => [number, number, number]): THREE.BufferGeometry {
    const ll: number[] = [], col: number[] = [];
    lines.forEach((raw, li) => {
      const line = densify(raw, 1.0);
      const c = colorOf(li);
      for (let i = 0; i < line.length - 1; i++) {
        const [x0, y0] = line[i], [x1, y1] = line[i + 1];
        if (Math.abs(x1 - x0) > 180) continue; // Datumsgrenze nicht quer über die Karte ziehen
        ll.push(x0 * RAD, y0 * RAD, x1 * RAD, y1 * RAD);
        col.push(...c, ...c);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('lonlat', new THREE.Float32BufferAttribute(ll, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ll.length / 2 * 3), 3));
    return g;
  }

  private lineColor(kind: 'border' | 'coast'): [number, number, number] {
    const satLike = this.base === 'satellit' || this.base === 'nacht';
    if (kind === 'border' && this.base === 'physisch') return [0.25, 0.22, 0.25];
    if (kind === 'border') return satLike ? [1, 1, 1] : this.dark && this.base !== 'physisch' ? [0.93, 0.95, 0.9] : [1, 0.99, 0.94];
    return satLike ? [0.75, 0.85, 1] : this.dark && this.base !== 'physisch' ? [0.55, 0.78, 0.82] : [0.12, 0.33, 0.4];
  }

  private ensureLod(i: 0 | 1 | 2): void {
    if (this.borderLines[i]) return;
    const L = level(i);
    const mk = (m: MultiLineString, kind: 'border' | 'coast') => {
      const c = this.lineColor(kind);
      const seg = new THREE.LineSegments(this.lineGeometry(m.coordinates as number[][][], () => c), this.lineMat);
      seg.frustumCulled = false;
      seg.visible = false;
      seg.userData.kind = kind;
      this.scene.add(seg);
      return seg;
    };
    this.borderLines[i] = mk(L.borders, 'border');
    this.coastLines[i] = mk(L.coasts, 'coast');
  }

  private recolorLines(): void {
    for (const set of [this.borderLines, this.coastLines]) for (const s of set) {
      if (!s) continue;
      const c = this.lineColor(s.userData.kind);
      const a = s.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) a.setXYZ(i, c[0], c[1], c[2]);
      a.needsUpdate = true;
    }
  }

  private buildGraticule(): THREE.LineSegments {
    const lines: number[][][] = [], cols: [number, number, number][] = [];
    const plain: [number, number, number] = [0.55, 0.6, 0.7];
    for (let lon = -180; lon <= 180; lon += 15) {
      const pts: number[][] = [];
      for (let lat = -90; lat <= 90; lat += 2) pts.push([lon === 180 ? 179.999 : lon, lat]);
      lines.push(pts);
      cols.push(lon === 0 ? [0.9, 0.35, 0.3] : plain);
    }
    const special: Record<number, [number, number, number]> = {
      0: [0.95, 0.3, 0.25], 23.44: [0.95, 0.6, 0.15], [-23.44]: [0.95, 0.6, 0.15], 66.56: [0.3, 0.6, 0.95], [-66.56]: [0.3, 0.6, 0.95],
    };
    const lats = [-75, -60, -45, -30, -15, 15, 30, 45, 60, 75, 0, 23.44, -23.44, 66.56, -66.56];
    for (const lat of lats) {
      const pts: number[][] = [];
      for (let lon = -180; lon <= 180; lon += 2) pts.push([Math.min(lon, 179.999), lat]);
      lines.push(pts);
      cols.push(special[lat] ?? plain);
    }
    const seg = new THREE.LineSegments(this.lineGeometry(lines, i => cols[i]), this.gratMat);
    seg.frustumCulled = false;
    return seg;
  }

  // ---------- Ebenen ----------

  setDark(dark: boolean): void {
    this.dark = dark;
    this.applyBaseUniforms();
    this.recolorLines();
    this.request();
  }

  setBase(base: BaseLayer): void {
    this.base = base;
    const tex = base === 'physisch' || base === 'satellit' || base === 'nacht' ? base : null;
    if (tex && !this.textures[tex] && this.texUrls[tex]) {
      const t = new THREE.TextureLoader().load(this.texUrls[tex]!, () => this.request());
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.textures[tex] = t;
    }
    if (tex && this.textures[tex]) this.surfMat.uniforms.uBase.value = this.textures[tex];
    this.applyBaseUniforms();
    this.recolorLines();
    this.request();
  }

  get baseLayer(): BaseLayer { return this.base; }

  private applyBaseUniforms(): void {
    const u = this.surfMat.uniforms;
    const raster = this.base === 'physisch' || this.base === 'satellit' || this.base === 'nacht';
    u.uUseBase.value = raster ? 1 : 0;
    u.uOcean.value.set(this.dark ? '#5a939f' : '#7dbcc6');
    u.uShade.value = this.base === 'nacht' ? 0.2 : 1;
    u.uUseRelief.value = raster ? 0 : 1;
    if (!raster && this.texUrls.physisch) {
      if (!this.textures.physisch) {
        const t = new THREE.TextureLoader().load(this.texUrls.physisch, () => this.request());
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        this.textures.physisch = t;
      }
      u.uRelief.value = this.textures.physisch;
    }
    (this.atmo.material as THREE.ShaderMaterial).uniforms.uColor.value.set(this.dark ? '#58c4d6' : '#ffffff');
  }

  setLayers(o: Partial<LayerOptions>): void {
    Object.assign(this.layers, o);
    this.grat.visible = this.layers.graticule;
    this.refreshLabels();
    this.request();
  }

  /** Länderflächen zeichnen; `key` beschreibt den Zustand – gleicher Schlüssel = nichts zu tun. */
  drawOverlay(spec: OverlaySpec, key: string): void {
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    this.overlay.draw(spec);
    this.overlayTex.needsUpdate = true;
    this.request();
  }

  /** Hervorhebungen (kleine, schnelle Ebene über den Flächen). */
  drawHighlights(h: Highlight[]): void {
    this.outlines = h;
    this.high.draw(h);
    this.highTex.needsUpdate = true;
    this.request();
  }

  /** Routen, Puzzleteile usw. – ersetzt die vorherigen */
  setVectors(items: VecItem[]): void { this.extra = items; this.request(); }

  private drawVectors(): void {
    const lv = level((this.view.zoom < 2.2 ? 0 : this.view.zoom < 7 ? 1 : 2) as 0 | 1 | 2).countries;
    const items: VecItem[] = [];
    for (const h of this.outlines) {
      const stroke = h.outline ?? h.color;
      if (!stroke) continue;
      const st = { stroke, width: h.width ?? 3, dash: h.dash ? [7, 6] : undefined, glow: h.quiet || (h.dash && this.base !== 'satellit' && this.base !== 'nacht') ? undefined : '#ffffff' };
      if (h.ids.length) { const set = new Set(h.ids); for (const f of lv) if (set.has(f.properties.id)) items.push({ geo: f.geometry, ...st }); }
      if (h.geo) items.push({ geo: h.geo, ...st });
    }
    items.push(...this.extra);
    const w = this.el.clientWidth, hh = this.el.clientHeight, t = smooth(this.morph), c = this.camera.position, p = this.tmpV;
    this.vec.draw(items, (lon, lat, o) => {
      const s = sphere(lon, lat, 1);
      if (t > 0) { const [fx, fy] = equalEarth(lon, lat); p.set(lerp(s[0], fx, t), lerp(s[1], fy, t), lerp(s[2], 0, t)); } else p.set(s[0], s[1], s[2]);
      o.v = t >= 0.5 || (c.x - p.x) * s[0] + (c.y - p.y) * s[1] + (c.z - p.z) * s[2] > 0;
      if (!o.v) return;
      p.project(this.camera);
      if (p.z > 1) { o.v = false; return; }
      o.x = (p.x + 1) / 2 * w; o.y = (1 - p.y) / 2 * hh;
    }, t > 0.3);
  }

  setCrosshair(on: boolean): void { this.cross.hidden = !on; this.crossByKey = false; }
  /** Fadenkreuz erschien, weil der Globus per Tastatur angesteuert wurde */
  private crossByKey = false;

  setLabels(l: LabelSpec[]): void {
    this.labels = [...l].sort((a, b) => a.rank - b.rank || (a.kind === 'country' ? -1 : 1));
    for (const el of this.labelEls.values()) el.remove();
    this.labelEls.clear();
    for (const s of l) {
      const el = document.createElement('div');
      el.className = 'lbl lbl-' + s.kind;
      el.textContent = s.text;
      el.style.display = 'none';
      (el as any)._w = s.text.length * (s.kind === 'country' ? 7.2 : 6.2) + 8;
      this.domLayer.appendChild(el);
      this.labelEls.set(s.kind + s.id, el);
    }
    this.request();
  }

  /** Dauerhafte Deko-Marker (z. B. Vulkane), bleiben neben den Spiel-Markern bestehen. */
  setDecor(ms: PointMarker[]): void {
    this.decor = ms;
    this.setMarkers(this.lastMarkers);
  }

  setMarkers(input: PointMarker[]): void {
    this.lastMarkers = input;
    const ms = [...input, ...this.decor];
    const keep = new Set(ms.map(m => m.id));
    for (const [id, v] of this.markerEls) if (!keep.has(id)) { v.el.remove(); this.markerEls.delete(id); }
    for (const m of ms) {
      let v = this.markerEls.get(m.id);
      if (!v) {
        const el = document.createElement(m.onClick ? 'button' : 'div');
        this.domLayer.appendChild(el);
        v = { el, m };
        this.markerEls.set(m.id, v);
      }
      v.m = m;
      v.el.className = 'mk ' + m.className;
      if (m.onClick) (v.el as HTMLButtonElement).tabIndex = -1;
      v.el.innerHTML = m.html ?? '';
      if (m.title) { v.el.title = m.title; v.el.setAttribute('aria-label', m.title); }
      if (m.onClick) {
        const cb = m.onClick;
        v.el.onclick = (e) => { e.stopPropagation(); cb(); };
        v.el.onpointerdown = (e) => e.stopPropagation();
      }
    }
    this.request();
  }

  get markers(): PointMarker[] { return this.lastMarkers; }

  // ---------- Kamera ----------

  setMorph(flat: boolean, ms = 1400): void {
    const to = flat ? 1 : 0;
    if (this.reducedMotion) ms = 1;
    this.morphAnim = { from: this.morph, to, t0: performance.now(), ms };
    // Ziel-Ausschnitt gleichzeitig mitbewegen: flach = Karte passend einpassen, Globus = nicht kleiner als 1
    // Vom (fast) ganzen Globus kommend: ganze Karte zeigen
    const start = flat && this.view.zoom <= 1.3 ? { ...this.view, zoom: this.flatFitZoom() } : { ...this.view };
    const target = flat ? this.fitFlat(start) : { ...this.view, zoom: Math.max(1, this.view.zoom) };
    this.anim = { from: { ...this.view }, to: target, t0: performance.now(), ms };
    this.request();
  }

  /** Flache Karte: nie über den Kartenrand hinaus schieben; ganz herausgezoomt = Karte mittig. */
  /** Zoom, bei dem die ganze Equal-Earth-Karte ins Bild passt. */
  private flatFitZoom(): number {
    const tanHalf = Math.tan((this.camera.fov / 2) * RAD);
    const aspect = this.freeAspect || 1;
    return Math.min(4.8 * tanHalf / (1.317 * 1.04), 4.8 * tanHalf * aspect / (2.706 * 1.04));
  }

  private fitFlat(v: ViewState): ViewState {
    const tanHalf = Math.tan((this.camera.fov / 2) * RAD);
    const aspect = this.freeAspect || 1;
    const W = 2.706, H = 1.317; // halbe Breite/Höhe der Equal-Earth-Karte
    v.zoom = Math.min(80, Math.max(this.flatFitZoom(), v.zoom));
    const halfH = 4.8 / v.zoom * tanHalf, halfW = halfH * aspect;
    let [x, y] = equalEarth(Math.max(-180, Math.min(180, v.lon)), Math.max(-89, Math.min(89, v.lat)));
    const mx = Math.max(0, W - halfW), my = Math.max(0, H - halfH);
    x = Math.max(-mx, Math.min(mx, x));
    y = Math.max(-my, Math.min(my, y));
    const ll = unEqualEarth(x, y);
    if (ll) { v.lon = ll[0]; v.lat = ll[1]; }
    return v;
  }

  get isFlat(): boolean { return (this.morphAnim?.to ?? this.morph) > 0.5; }

  flyTo(lon: number, lat: number, zoom = this.view.zoom, ms = 1200): void {
    if (this.reducedMotion) ms = 1;
    // weiter Weg: erst etwas herauszoomen (wirkt wie ein Flug)
    const to = { lon, lat, zoom };
    this.anim = { from: { ...this.view }, to: this.isFlat ? this.fitFlat(to) : to, t0: performance.now(), ms };
    this.velocity = { lon: 0, lat: 0 };
    this.request();
  }

  private clampView(): void {
    const v = this.view;
    v.zoom = Math.min(80, Math.max(this.isFlat ? 0.3 : 0.7, v.zoom));
    if (this.isFlat) {
      // während des Umschaltens übernimmt die Animation das Einpassen
      if (!this.morphAnim) this.fitFlat(v);
    } else {
      v.lat = Math.max(-85, Math.min(85, v.lat));
      v.lon = ((v.lon + 540) % 360) - 180;
    }
  }

  private placeCamera(): void {
    const v = this.view;
    const t = smooth(this.morph);
    const g = sphere(v.lon, v.lat, 1 + 2.45 / v.zoom);
    const [fx, fy] = equalEarth(v.lon, v.lat);
    const fd = 4.8 / v.zoom;
    const pos = new THREE.Vector3(lerp(g[0], fx, t), lerp(g[1], fy, t), lerp(g[2], fd, t));
    const target = new THREE.Vector3(lerp(0, fx, t), lerp(0, fy, t), 0);
    this.camera.position.copy(pos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    this.camera.near = Math.max(0.0005, (1 + 2.45 / v.zoom - 1) * 0.3 * (1 - t) + fd * 0.05 * t);
    this.camera.updateProjectionMatrix();
  }

  /** Bildschirm -> Länge/Breite (null, wenn neben die Erde geklickt). */
  pick(clientX: number, clientY: number): [number, number] | null {
    if (this.morphAnim) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (this.morph < 0.5) {
      const b = o.dot(d), c = o.dot(o) - 1, disc = b * b - c;
      if (disc < 0) return null;
      const s = -b - Math.sqrt(disc);
      const p = o.clone().addScaledVector(d, s);
      return unsphere(p.x, p.y, p.z);
    }
    if (Math.abs(d.z) < 1e-6) return null;
    const s = -o.z / d.z;
    const p = o.clone().addScaledVector(d, s);
    return unEqualEarth(p.x, p.y);
  }

  /** Länge/Breite -> Bildschirm (null, wenn verdeckt). */
  private tmpV = new THREE.Vector3();
  project(lon: number, lat: number): [number, number] | null {
    const t = smooth(this.morph);
    const s = sphere(lon, lat, 1);
    const p = this.tmpV;
    if (t > 0) {
      const [fx, fy] = equalEarth(lon, lat);
      p.set(lerp(s[0], fx, t), lerp(s[1], fy, t), lerp(s[2], 0, t));
    } else p.set(s[0], s[1], s[2]);
    if (t < 0.5) {
      const c = this.camera.position;
      if ((c.x - p.x) * s[0] + (c.y - p.y) * s[1] + (c.z - p.z) * s[2] <= 0.02) return null;
    }
    p.project(this.camera);
    if (p.x < -1.2 || p.x > 1.2 || p.y < -1.2 || p.y > 1.2) return null;
    if (p.z > 1) return null;
    const w = this.el.clientWidth, h = this.el.clientHeight;
    return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
  }

  // ---------- Eingabe ----------

  private bindInput(): void {
    const c = this.renderer.domElement;
    const pts = new Map<number, { x: number; y: number }>();
    let down: { x: number; y: number; t: number } | null = null;
    let moved = 0;
    let multi = false;
    let pinch0 = 0, zoom0 = 1;
    let lastMove = { x: 0, y: 0, t: 0 };
    const touch = () => { this.lastInput = performance.now(); };
    for (const ev of ['pointerdown', 'wheel', 'keydown'] as const) c.addEventListener(ev, touch, { passive: true });
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { down = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; multi = false; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = this.view.zoom; multi = true; }
      this.anim = null;
      this.velocity = { lon: 0, lat: 0 };
      lastMove = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    c.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) { this.view.zoom = zoom0 * dist / pinch0; this.clampView(); this.changed(); }
        moved += 10;
        return;
      }
      if (down) moved = Math.max(moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      if (moved < 4 && e.pointerType !== 'mouse') return; // Fingerzittern ignorieren
      this.dragBy(dx, dy);
      const now = performance.now();
      const dt = Math.max(1, now - lastMove.t);
      const k = this.degPerPx();
      this.velocity = { lon: -dx * k / dt * 16, lat: dy * k / dt * 16 };
      lastMove = { x: e.clientX, y: e.clientY, t: now };
    });
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      const tol = e.pointerType === 'mouse' ? 5 : 12;
      if (pts.size === 0 && down && !multi && moved < tol && performance.now() - down.t < 700) {
        const ll = this.pick(e.clientX, e.clientY);
        if (ll) this.onCountryClick(countryAt(ll[0], ll[1]), ll[0], ll[1]);
        this.velocity = { lon: 0, lat: 0 };
      }
      if (performance.now() - lastMove.t > 80) this.velocity = { lon: 0, lat: 0 };
      if (pts.size === 0) down = null;
      this.request();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.anim = null;
      const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016));
      this.view.zoom *= f;
      this.clampView();
      this.changed();
    }, { passive: false });
    c.addEventListener('dblclick', e => {
      if (!this.allowDblZoom) return;
      const ll = this.pick(e.clientX, e.clientY);
      if (ll) this.flyTo(ll[0], ll[1], this.view.zoom * 2, 600);
    });
    c.tabIndex = 0;
    // Mit der Tastatur angesteuert: Fadenkreuz zeigen, Enter wählt die Mitte
    c.addEventListener('focus', () => { if (this.cross.hidden && c.matches(':focus-visible')) { this.cross.hidden = false; this.crossByKey = true; } });
    const hideCross = () => { if (this.crossByKey) { this.cross.hidden = true; this.crossByKey = false; } };
    c.addEventListener('blur', hideCross);
    c.addEventListener('pointerdown', hideCross);
    c.addEventListener('keydown', e => {
      const k = this.degPerPx() * 40;
      const map: Record<string, () => void> = {
        ArrowLeft: () => (this.view.lon -= k), ArrowRight: () => (this.view.lon += k),
        ArrowUp: () => (this.view.lat += k), ArrowDown: () => (this.view.lat -= k),
        '+': () => (this.view.zoom *= 1.25), '-': () => (this.view.zoom /= 1.25),
      };
      if (map[e.key]) { e.preventDefault(); map[e.key](); this.clampView(); this.changed(); }
      if ((e.key === 'Enter' || e.key === ' ') && !this.cross.hidden) {
        e.preventDefault();
        e.stopPropagation();
        const r = c.getBoundingClientRect();
        const ll = this.pick(r.left + (r.width - this.pad) / 2, r.top + r.height / 2);
        if (ll) this.onCountryClick(countryAt(ll[0], ll[1]), ll[0], ll[1]);
      }
    });
  }

  private degPerPx(): number {
    const h = Math.max(200, this.el.clientHeight);
    return (this.morph > 0.5 ? 130 : 115) / (h * this.view.zoom);
  }

  private dragBy(dx: number, dy: number): void {
    const k = this.degPerPx();
    if (this.morph > 0.5) {
      this.view.lon -= dx * k * 1.25;
      this.view.lat += dy * k;
    } else {
      this.view.lon -= dx * k / Math.max(0.35, Math.cos(this.view.lat * RAD) ** 0.5);
      this.view.lat += dy * k;
    }
    this.clampView();
    this.changed();
  }

  private changed(): void { this.request(); this.onViewChange(); }

  request(): void { this.dirty = true; }

  private resize(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.vec.resize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    // Bedienfeld schwebt über der Bühne: Bildmitte in den freien Teil schieben
    if (this.pad > 0) this.camera.setViewOffset(w, h, this.pad / 2, 0, w, h); else this.camera.clearViewOffset();
    this.cross.style.left = `${(w - this.pad) / 2}px`;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  private pad = 0;
  /** rechts verdeckte Breite in Pixeln */
  setPad(px: number): void { if (Math.abs(px - this.pad) < 1) return; this.pad = px; this.resize(); }
  /** sichtbare Breite */
  get freeWidth(): number { return Math.max(1, this.el.clientWidth - this.pad); }
  private get freeAspect(): number { return this.freeWidth / Math.max(1, this.el.clientHeight); }

  // ---------- Schleife ----------

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    const now = performance.now();
    if (this.anim) {
      const t = Math.min(1, (now - this.anim.t0) / this.anim.ms);
      const e = ease(t);
      const { from, to } = this.anim;
      const far = Math.min(1, Math.hypot(((to.lon - from.lon + 540) % 360) - 180, to.lat - from.lat) / 90);
      const hop = Math.sin(Math.PI * e) * far * 0.45;
      this.view.lon = this.isFlat ? lerp(from.lon, to.lon, e) : lerpLon(from.lon, to.lon, e);
      this.view.lat = lerp(from.lat, to.lat, e);
      this.view.zoom = Math.exp(lerp(Math.log(from.zoom), Math.log(to.zoom), e)) * (1 - hop);
      this.clampView();
      if (t >= 1) this.anim = null;
      this.dirty = true;
      this.onViewChange();
    } else if (Math.abs(this.velocity.lon) + Math.abs(this.velocity.lat) > 0.002) {
      this.view.lon += this.velocity.lon;
      this.view.lat += this.velocity.lat;
      this.velocity.lon *= 0.92;
      this.velocity.lat *= 0.92;
      this.clampView();
      this.dirty = true;
    }
    if (this.morphAnim) {
      const t = Math.min(1, (now - this.morphAnim.t0) / this.morphAnim.ms);
      this.morph = lerp(this.morphAnim.from, this.morphAnim.to, ease(t));
      if (t >= 1) this.morphAnim = null;
      this.dirty = true;
    }
    // Leerlauf: Globus dreht sich langsam weiter (nur Globus, ohne laufende Animation)
    if (this.fx.idleSpin && !this.reducedMotion && !this.anim && !this.morphAnim && this.morph < 0.01 && now - this.lastInput > 20000) {
      this.view.lon = ((this.view.lon + 0.03 + 540) % 360) - 180;
      this.dirty = true;
    }
    // Effekte allein laufen mit ~30 Bildern/s (schont Akku und schwächere Geräte)
    const animate = !this.reducedMotion && (this.fx.clouds || this.fx.waves);
    if (animate && !this.dirty && now - this.lastFx >= 32) this.dirty = true;
    if (this.plane && performance.now() - this.plane.t0 < this.plane.ms + 50) this.dirty = true;
    if (this.dayNight.on && !this.dirty && now - this.lastFx >= 1000) this.dirty = true;
    if (this.dirty) this.lastFx = now;
    if (!this.dirty) return;
    this.dirty = false;
    this.frame(now);
  };

  /** Letzte Eingabe zurücksetzen (z. B. bei Klick im Bedienfeld), damit der Globus nicht wegdreht. */
  poke(): void { this.lastInput = performance.now(); }

  private frame(now = performance.now()): void {
    const time = now / 1000;
    const u = this.surfMat.uniforms;
    const raster = this.base === 'physisch' || this.base === 'satellit';
    const wavesOn = this.fx.waves && !this.reducedMotion && this.base !== 'nacht';
    u.uTime.value = time;
    u.uWaves.value = wavesOn ? (raster ? 1 : 0.8) * Math.min(1, 0.45 + this.view.zoom * 0.15) : 0;
    u.uWaveScale.value = 0.11 * Math.max(400, this.el.clientHeight) * Math.pow(this.view.zoom, 0.9);
    const cloudsOn = this.fx.clouds && this.base !== 'nacht' && this.base !== 'wissen';
    this.clouds.visible = cloudsOn;
    if (cloudsOn) {
      const cu = this.cloudMat.uniforms;
      cu.uTime.value = this.reducedMotion ? 0 : time;
      cu.uMorph.value = this.morph;
      cu.uLight.value.copy(this.surfMat.uniforms.uLight.value);
      // beim Heranzoomen und während Fragen ausblenden, damit die Karte lesbar bleibt
      const zoomFade = 1 - Math.min(1, Math.max(0, (this.view.zoom - 3) / 5));
      cu.uOpacity.value = (this.fx.cloudDim ? 0.3 : 0.72) * zoomFade * (this.base === 'politisch' ? 0.75 : 1);
      cu.uTint.value.set(this.dark ? '#d9e2ef' : '#ffffff');
    }
    // Tag/Nacht
    const dn = this.dayNight.on;
    u.uDayNight.value = dn ? 1 : 0;
    if (dn) {
      if (!this.textures.nacht && this.texUrls.nacht) {
        const t = new THREE.TextureLoader().load(this.texUrls.nacht, () => this.request());
        t.colorSpace = THREE.NoColorSpace;
        this.textures.nacht = t;
      }
      if (this.textures.nacht) u.uNightTex.value = this.textures.nacht;
      const ss = subsolarPoint(this.sunDate());
      const sv = sphere(ss.lon, ss.lat, 1);
      u.uSun.value.set(sv[0], sv[1], sv[2]);
      this.cloudMat.uniforms.uSun.value.set(sv[0], sv[1], sv[2]);
      this.sunPos = [ss.lon, ss.lat];
    } else this.sunPos = null;
    this.cloudMat.uniforms.uDayNight.value = dn ? 1 : 0;
    this.surfMat.uniforms.uMorph.value = this.morph;
    this.lineMat.uniforms.uMorph.value = this.morph;
    this.gratMat.uniforms.uMorph.value = this.morph;
    const atmoMat = this.atmo.material as THREE.ShaderMaterial;
    atmoMat.uniforms.uOpacity.value = (this.dark ? 0.75 : 0.95) * (1 - Math.min(1, this.morph * 3));
    this.atmo.visible = this.morph < 0.34;
    // Licht kommt von links oben, relativ zur Kamera
    const camDir = this.camera.position.clone().normalize();
    const left = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), camDir).normalize();
    this.surfMat.uniforms.uLight.value.copy(camDir.clone().addScaledVector(left, 0.55).add(new THREE.Vector3(0, 0.45, 0)));

    const z = this.view.zoom;
    const lod = (z < 2.2 ? 0 : z < 7 ? 1 : 2) as 0 | 1 | 2;
    if (lod !== this.lod) {
      this.ensureLod(lod);
      this.lod = lod;
    }
    for (let i = 0; i < 3; i++) {
      const on = i === lod;
      if (this.borderLines[i]) this.borderLines[i]!.visible = on && this.layers.borders;
      if (this.coastLines[i]) this.coastLines[i]!.visible = on;
    }
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
    this.drawVectors();
    this.updateDom();
  }

  private refreshLabels(): void { this.request(); }

  sunDate(): Date { return new Date(Date.now() + this.dayNight.offsetHours * 3600_000); }
  private sunPos: [number, number] | null = null;

  /** Flugzeug entlang einer Route fliegen lassen. */
  flyPlane(pts: [number, number][] | null, ms = 6000, done?: () => void): void {
    if (this.plane) this.plane.el.remove();
    this.plane = null;
    if (!pts) return;
    const el = document.createElement('div');
    el.className = 'mk plane';
    el.innerHTML = '<span>✈</span>';
    this.domLayer.appendChild(el);
    this.plane = { el, pts, t0: performance.now(), ms: this.reducedMotion ? 1 : ms, done };
    this.request();
  }

  private updateDom(): void {
    const z = this.view.zoom;
    if (this.sunPos) {
      const p = this.project(this.sunPos[0], this.sunPos[1]);
      this.sunEl.style.display = p ? '' : 'none';
      if (p) this.sunEl.style.transform = `translate(${p[0]}px, ${p[1]}px)`;
    } else this.sunEl.style.display = 'none';
    if (this.plane) {
      const pl = this.plane;
      const t = Math.min(1, (performance.now() - pl.t0) / pl.ms);
      const f = t * (pl.pts.length - 1), i = Math.min(pl.pts.length - 2, Math.floor(f));
      const a = pl.pts[i], b = pl.pts[i + 1], k = f - i;
      const cur: [number, number] = [a[0] + (((b[0] - a[0] + 540) % 360) - 180) * k, a[1] + (b[1] - a[1]) * k];
      const p = this.project(cur[0], cur[1]), q = this.project(b[0], b[1]);
      if (p) {
        const ang = q ? Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI : 0;
        pl.el.style.display = '';
        pl.el.style.transform = `translate(${p[0]}px, ${p[1]}px) rotate(${ang}deg)`;
      } else pl.el.style.display = 'none';
      if (t < 1) this.dirty = true;
      else if (pl.done) { const d = pl.done; pl.done = undefined; d(); }
    }
    const placed: [number, number, number, number][] = [];
    const overlaps = (a: number, b: number, c: number, d: number) => placed.some(p => a < p[2] && c > p[0] && b < p[3] && d > p[1]);
    const put = (el: HTMLElement, p: [number, number] | null) => {
      const st = el as HTMLElement & { _v?: string };
      const v = p ? `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)` : '';
      if (st._v === v) return;
      st._v = v;
      if (p) { el.style.display = ''; el.style.transform = v; } else el.style.display = 'none';
    };
    for (const { el, m } of this.markerEls.values()) put(el, (m.minZoom ?? 0) <= z ? this.project(m.lon, m.lat) : null);
    const minZoomFor = (rank: number, kind: string) => kind === 'capital' ? [0, 2.2, 2.8, 3.8, 5, 7][rank] : [0, 0.9, 1.5, 2.3, 3.4, 5][rank];
    for (const s of this.labels) {
      const el = this.labelEls.get(s.kind + s.id)!;
      const on = s.kind === 'country' ? this.layers.labels : this.layers.capitals;
      if (!on || z < minZoomFor(s.rank, s.kind)) { put(el, null); continue; }
      const p = this.project(s.lon, s.lat);
      if (!p) { put(el, null); continue; }
      const w = (el as any)._w as number, h = 16;
      const a = p[0] - w / 2, b = p[1] - h / 2, c = p[0] + w / 2, d = p[1] + h / 2;
      if (overlaps(a, b, c, d)) { put(el, null); continue; }
      placed.push([a, b, c, d]);
      put(el, p);
    }
  }
}

function smooth(m: number): number { return m * m * (3 - 2 * m); }
