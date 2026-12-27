// Effekte für den Globus: ziehende Wolken (vorberechnete Noise-Textur, im Shader verschoben) und Vulkane.
import * as THREE from 'three';

export const CLOUD_VS = (proj: string) => /* glsl */ `
  attribute vec2 lonlat;
  varying vec2 vLL;
  varying vec3 vN;
  ${proj}
  void main() {
    vLL = lonlat;
    vN = normalize(mix(projSphere(lonlat, 1.0), vec3(0.0, 0.0, 1.0), uMorph));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(proj(lonlat, 0.012), 1.0);
  }
`;

export const CLOUD_FS = /* glsl */ `
  uniform sampler2D uTex;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uMorph;
  uniform vec3 uLight;
  uniform vec3 uTint;
  uniform vec3 uSun;
  uniform float uDayNight;
  varying vec2 vLL;
  varying vec3 vN;
  void main() {
    float lat = vLL.y;
    // Windgürtel: Passat (nach Westen) in den Tropen, Westwinde (nach Osten) in mittleren Breiten
    // ohne Scherung: zwei Proben (nach Westen / nach Osten) werden je nach Breite überblendet
    float w = smoothstep(0.42, 0.62, abs(lat));
    float d = uTime * 0.0035;
    float v = (lat + 1.5707963) / 3.14159265;
    float u = (vLL.x + 3.14159265) / 6.2831853;
    float aW = texture2D(uTex, vec2(u + d, v)).r;
    float aE = texture2D(uTex, vec2(u - d + 0.41, v)).r;
    float a = mix(aW, aE, w);
    float detail = mix(texture2D(uTex, vec2(u + d * 1.6, v)).g, texture2D(uTex, vec2(u - d * 1.6 + 0.23, v)).g, w);
    a *= 0.7 + 0.6 * detail;
    a = clamp(a, 0.0, 1.0);
    float l = max(dot(normalize(vN), normalize(uLight)), 0.0);
    vec3 col = uTint * mix(0.72 + 0.32 * l, 1.0, uMorph) * (0.88 + 0.12 * detail);
    if (uDayNight > 0.0) {
      float cl = cos(vLL.y);
      float dn = dot(vec3(cl * sin(vLL.x), sin(vLL.y), cl * cos(vLL.x)), normalize(uSun));
      col *= mix(1.0, 0.18, (1.0 - smoothstep(-0.12, 0.06, dn)) * uDayNight);
    }
    float alpha = a * uOpacity;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

export function cloudMaterial(projGlsl: string, tex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CLOUD_VS(projGlsl),
    fragmentShader: CLOUD_FS,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uTex: { value: tex },
      uTime: { value: 0 },
      uOpacity: { value: 0.8 },
      uMorph: { value: 0 },
      uLight: { value: new THREE.Vector3(0, 0, 1) },
      uTint: { value: new THREE.Color('#ffffff') },
      uSun: { value: new THREE.Vector3(0, 0, 1) },
      uDayNight: { value: 0 },
    },
  });
}

/** Bekannte aktive Vulkane (Auswahl) mit kurzem Fakt für Kinder. */
export interface Volcano { name: string; land: string; lat: number; lon: number; fact: string }

export const VOLCANOES: Volcano[] = [
  { name: 'Ätna', land: 'Italien', lat: 37.751, lon: 14.993, fact: 'Der höchste und aktivste Vulkan Europas – er bricht fast jedes Jahr aus.' },
  { name: 'Stromboli', land: 'Italien', lat: 38.789, lon: 15.213, fact: 'Spuckt seit über 2000 Jahren alle paar Minuten Lava – der „Leuchtturm des Mittelmeers“.' },
  { name: 'Vesuv', land: 'Italien', lat: 40.821, lon: 14.426, fact: 'Hat im Jahr 79 die Stadt Pompeji unter Asche begraben.' },
  { name: 'Hekla', land: 'Island', lat: 63.983, lon: -19.666, fact: 'Galt im Mittelalter als „Tor zur Hölle“.' },
  { name: 'Reykjanes-Halbinsel', land: 'Island', lat: 63.88, lon: -22.42, fact: 'Hier bricht seit 2021 immer wieder Lava aus Erdspalten hervor.' },
  { name: 'Kīlauea', land: 'USA (Hawaii)', lat: 19.421, lon: -155.287, fact: 'Einer der aktivsten Vulkane der Welt – seine Lava fließt bis ins Meer.' },
  { name: 'Mauna Loa', land: 'USA (Hawaii)', lat: 19.475, lon: -155.608, fact: 'Der größte aktive Vulkan der Erde, vom Meeresboden aus gemessen über 9 km hoch.' },
  { name: 'Mount St. Helens', land: 'USA', lat: 46.191, lon: -122.196, fact: '1980 sprengte ein Ausbruch die ganze Bergspitze weg.' },
  { name: 'Popocatépetl', land: 'Mexiko', lat: 19.023, lon: -98.622, fact: 'Der Name bedeutet „rauchender Berg“ – er raucht fast immer.' },
  { name: 'Cotopaxi', land: 'Ecuador', lat: -0.677, lon: -78.436, fact: 'Einer der höchsten aktiven Vulkane der Welt, mit Gletscher auf dem Gipfel – direkt am Äquator.' },
  { name: 'Villarrica', land: 'Chile', lat: -39.42, lon: -71.93, fact: 'In seinem Krater brodelt oft ein Lavasee.' },
  { name: 'Nyiragongo', land: 'Demokratische Republik Kongo', lat: -1.52, lon: 29.25, fact: 'Hat einen der größten Lavaseen der Welt.' },
  { name: 'Erta Ale', land: 'Äthiopien', lat: 13.6, lon: 40.67, fact: 'Bedeutet „rauchender Berg“; hier liegt einer der heißesten Orte der Erde.' },
  { name: 'Piton de la Fournaise', land: 'Frankreich (Réunion)', lat: -21.244, lon: 55.708, fact: 'Bricht auf der Insel Réunion fast jedes Jahr aus.' },
  { name: 'Sakurajima', land: 'Japan', lat: 31.585, lon: 130.657, fact: 'Spuckt so oft Asche, dass die Nachbarstadt Asche-Müllbeutel verteilt.' },
  { name: 'Merapi', land: 'Indonesien', lat: -7.54, lon: 110.446, fact: 'Der Name bedeutet „Feuerberg“ – einer der aktivsten Vulkane Indonesiens.' },
  { name: 'Anak Krakatau', land: 'Indonesien', lat: -6.102, lon: 105.423, fact: 'Das „Kind des Krakatau“ wuchs ab 1927 aus dem Meer, wo der Krakatau 1883 explodierte.' },
  { name: 'Kljutschewskaja Sopka', land: 'Russland (Kamtschatka)', lat: 56.056, lon: 160.642, fact: 'Der höchste aktive Vulkan Asiens.' },
  { name: 'Yasur', land: 'Vanuatu', lat: -19.53, lon: 169.447, fact: 'Seit Hunderten von Jahren fast ununterbrochen aktiv – man kann bis an den Kraterrand gehen.' },
  { name: 'Mount Erebus', land: 'Antarktis', lat: -77.53, lon: 167.15, fact: 'Der südlichste aktive Vulkan der Erde – mit einem Lavasee mitten im Eis.' },
];
