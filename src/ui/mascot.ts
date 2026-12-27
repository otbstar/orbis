// Begleiter (0.3): drei selbst gezeichnete Weltenwanderer. Alle drei Tierarten legen in Wirklichkeit
// riesige Strecken zurück. Mimik statt Effekthascherei: Sie loben den Weg, trösten, fragen nach – und
// drängen nie (kein „Du hast mich vergessen“).
import type { CompanionId, Profile } from '../game/types';
import { h } from './dom';

export type Mood = 'ruhig' | 'froh' | 'denkt' | 'staunt' | 'schlaeft' | 'mitfuehlend';

export interface Companion { id: CompanionId; name: string; tier: string; art: string; fact: string; hallo: string }
export const COMPANIONS: Companion[] = [
  { id: 'pip', name: 'Pip', tier: 'Küstenseeschwalbe', art: 'neugierig und flink', fact: 'Küstenseeschwalben fliegen jedes Jahr von der Arktis bis in die Antarktis und zurück – so weit wie kein anderes Tier.', hallo: 'Ich bin Pip! Von oben sieht man am meisten.' },
  { id: 'nuri', name: 'Nuri', tier: 'Meeresschildkröte', art: 'ruhig und geduldig', fact: 'Meeresschildkröten spüren das Magnetfeld der Erde. Damit finden sie nach Jahren im Ozean zurück an ihren Strand.', hallo: 'Ich bin Nuri. Wir haben alle Zeit der Welt.' },
  { id: 'fips', name: 'Fips', tier: 'Polarfuchs', art: 'frech und mutig', fact: 'Eine Polarfüchsin lief in 76 Tagen von Spitzbergen bis nach Kanada – mehr als 3500 Kilometer, viel davon über Meereis.', hallo: 'Ich bin Fips! Umwege sind die besten Wege.' },
];
export const companion = (p: Pick<Profile, 'companion'>): Companion => COMPANIONS.find(c => c.id === p.companion) ?? COMPANIONS[0];

const INK = '#12303b';

function eyes(m: Mood, x1: number, x2: number, y: number, r: number, white = false): string {
  const both = (f: (x: number) => string) => f(x1) + f(x2);
  const line = (d: (x: number) => string) => both(x => `<path d="${d(x)}" fill="none" stroke="${white ? '#fff' : INK}" stroke-width="3.2" stroke-linecap="round"/>`);
  if (m === 'froh') return line(x => `M${x - r} ${y + 1.5}Q${x} ${y - r * 1.25} ${x + r} ${y + 1.5}`);
  if (m === 'schlaeft') return line(x => `M${x - r} ${y}Q${x} ${y + r * 0.9} ${x + r} ${y}`);
  const [dx, dy] = m === 'denkt' ? [1.6, -2.2] : m === 'mitfuehlend' ? [0, 1] : [0, 0];
  const R = m === 'staunt' ? r * 1.22 : r;
  const brow = m === 'mitfuehlend' ? `<path d="M${x1 - r} ${y - r - 2}L${x1 + r * 0.7} ${y - r - 5}M${x2 + r} ${y - r - 2}L${x2 - r * 0.7} ${y - r - 5}" stroke="${white ? '#fff' : INK}" stroke-width="2.4" stroke-linecap="round"/>` : '';
  return `<g class="lid">${both(x => `${white ? `<circle cx="${x}" cy="${y}" r="${R + 2.6}" fill="#fff"/>` : ''}<circle cx="${x + dx}" cy="${y + dy}" r="${R}" fill="${INK}"/><circle cx="${x + dx + R * 0.35}" cy="${y + dy - R * 0.38}" r="${R * 0.34}" fill="#fff"/>`)}</g>${brow}`;
}
const cheeks = (x1: number, x2: number, y: number) => `<ellipse cx="${x1}" cy="${y}" rx="6" ry="3.8" fill="#ff8f77" opacity=".5"/><ellipse cx="${x2}" cy="${y}" rx="6" ry="3.8" fill="#ff8f77" opacity=".5"/>`;

/** Kleidung; (x,y) = Scheitel, k = Breite des Kopfs, n = Halslinie */
function wear(id: string | null, x: number, y: number, k: number, n: number): { front: string } {
  const w = k / 2;
  switch (id) {
    case 'schal': return { front: `<path d="M${x - w * 0.86} ${n - 4}Q${x} ${n + 13} ${x + w * 0.86} ${n - 4}l1 9Q${x} ${n + 25} ${x - w * 0.88} ${n + 5}z" fill="#f2664b"/><path d="M${x + w * 0.38} ${n + 8}l15 2l-2 23l-13-2z" fill="#d94f36"/><path d="M${x + w * 0.35} ${n + 25}l13 2" stroke="#ffd9a0" stroke-width="3"/>` };
    case 'hut': return { front: `<ellipse cx="${x}" cy="${y + 9}" rx="${w * 1.12}" ry="7.5" fill="#b9854a"/><path d="M${x - w * 0.62} ${y + 8}Q${x - w * 0.6} ${y - 17} ${x} ${y - 16}Q${x + w * 0.6} ${y - 17} ${x + w * 0.62} ${y + 8}Q${x} ${y + 15} ${x - w * 0.62} ${y + 8}z" fill="#d6a467"/><path d="M${x - w * 0.63} ${y + 1}Q${x} ${y + 9} ${x + w * 0.63} ${y + 1}l0 6Q${x} ${y + 15} ${x - w * 0.63} ${y + 7}z" fill="#0d7377"/>` };
    case 'brille': return { front: `<path d="M${x - w * 0.96} ${y + 17}Q${x} ${y + 5} ${x + w * 0.96} ${y + 17}" stroke="#6b4a2c" stroke-width="6" fill="none"/>${[-1, 1].map(s => `<circle cx="${x + s * w * 0.36}" cy="${y + 12}" r="10.5" fill="#d8a24a"/><circle cx="${x + s * w * 0.36}" cy="${y + 12}" r="7.3" fill="#8fdbe0"/><path d="M${x + s * w * 0.36 - 4} ${y + 9}l5-3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`).join('')}` };
    case 'kompass': return { front: `<path d="M${x - w * 0.55} ${n}Q${x} ${n + 14} ${x + w * 0.55} ${n}" stroke="#6b4a2c" stroke-width="2.6" fill="none"/><circle cx="${x}" cy="${n + 17}" r="10" fill="#e0a93b"/><circle cx="${x}" cy="${n + 17}" r="7.2" fill="#fffaf0"/><path d="M${x} ${n + 11}l2.6 6h-5.2z" fill="#f2664b"/><path d="M${x} ${n + 23}l2.6-6h-5.2z" fill="${INK}"/>` };
    case 'krone': return { front: `<path d="M${x - w * 0.55} ${y + 9}L${x - w * 0.62} ${y - 13}l${w * 0.32} 9L${x} ${y - 19}l${w * 0.3} 15l${w * 0.32}-9L${x + w * 0.55} ${y + 9}Q${x} ${y + 16} ${x - w * 0.55} ${y + 9}z" fill="#ffc53d"/><circle cx="${x}" cy="${y + 4}" r="3.4" fill="#0d7377"/><circle cx="${x - w * 0.32}" cy="${y + 3}" r="2.4" fill="#f2664b"/><circle cx="${x + w * 0.32}" cy="${y + 3}" r="2.4" fill="#f2664b"/>` };
    default: return { front: '' };
  }
}

function pip(m: Mood, o: string | null): string {
  const open = m === 'froh' || m === 'staunt';
  return `<path d="M84 88Q104 92 117 80Q106 98 88 100Q104 106 113 103Q98 114 78 104z" fill="#b9c9cf"/>
  <path d="M47 112v7M67 112v7" stroke="#e2543c" stroke-width="4.5" stroke-linecap="round"/>
  <ellipse cx="57" cy="70" rx="39" ry="43" fill="#fbfdfc"/>
  <path d="M96 70a39 43 0 0 1-66 31Q74 106 88 48A39 43 0 0 1 96 70z" fill="#dfe9ea"/>
  <path d="M18.500 64Q15 24 57 24Q99 24 95.500 64Q85 50 57 52Q29 50 18.500 64z" fill="${INK}"/>
  <path d="M30 34Q40 27 54 27" stroke="#3b6472" stroke-width="4" stroke-linecap="round" fill="none"/>
  <g class="wing"><path d="M84 66Q104 72 100 98Q84 100 76 84z" fill="#a9bdc5"/><path d="M100 98Q90 99 82 92Q94 92 98 82z" fill="#6f8c98"/></g>
  <g class="wing l"><path d="M29 68Q9 76 15 99Q31 100 38 84z" fill="#c6d5da"/></g>
  ${cheeks(31, 83, 72)}${m === 'froh' || m === 'schlaeft' ? eyes(m, 41, 73, 62, 6) : eyes(m, 42, 72, 56, 5.6, true)}
  <path d="M48 65Q57 60 66 65L57 ${open ? 74 : 79}z" fill="#f2664b"/>${open ? `<path d="M50 70Q57 86 64 70L57 74z" fill="#c23f2a"/>` : ''}
  ${wear(o, 57, 26, 76, 86).front}`;
}
function nuri(m: Mood, o: string | null): string {
  const mouth = m === 'froh' || m === 'staunt' ? `<path d="M50 66Q60 80 70 66z" fill="#7c3a3a"/><path d="M55 71Q60 75 65 71Q60 77 55 71z" fill="#ff8f77"/>` : m === 'mitfuehlend' ? `<path d="M54 70Q60 66 66 70" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>` : `<path d="M52 66Q60 73 68 66" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  return `<ellipse cx="60" cy="88" rx="44" ry="29" fill="#8a5a34"/><path d="M104 88a44 29 0 0 1-85 11Q70 112 96 72Q104 79 104 88z" fill="#6f4526"/>
  <g fill="#b98148"><path d="M24 82l13-10l11 8l-4 15l-15 2z"/><path d="M96 82l-13-10l-11 8l4 15l15 2z"/></g>
  <g class="wing l"><path d="M26 92Q2 92 3 112Q22 117 38 105z" fill="#5fae92"/><circle cx="17" cy="105" r="3" fill="#3f8c73"/></g>
  <g class="wing"><path d="M94 92Q118 92 117 112Q98 117 82 105z" fill="#4c9b80"/><circle cx="103" cy="105" r="3" fill="#357d66"/></g>
  <ellipse cx="60" cy="100" rx="24" ry="15" fill="#f3dfae"/><path d="M60 86v28M40 96q20 7 40 0" stroke="#d9bf83" stroke-width="2.4" fill="none"/>
  <ellipse cx="60" cy="50" rx="36" ry="34" fill="#74c3a5"/><path d="M96 50a36 34 0 0 1-62 23.500Q80 78 88 28Q96 38 96 50z" fill="#5fae92"/>
  <g fill="#4c9b80"><ellipse cx="46" cy="25" rx="6" ry="4"/><ellipse cx="62" cy="21" rx="7" ry="3.600"/><ellipse cx="77" cy="27" rx="5" ry="3.600"/></g>
  <path d="M34 34Q40 24 50 21" stroke="#a6e0c8" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>
  ${cheeks(34, 86, 62)}${eyes(m, 45, 75, 49, 7)}${mouth}${wear(o, 60, 18, 72, 80).front}`;
}
function fips(m: Mood, o: string | null): string {
  const mouth = m === 'froh' || m === 'staunt' ? `<path d="M52 77Q60 90 68 77Q60 80 52 77z" fill="#7c3a3a"/>` : m === 'mitfuehlend' ? `<path d="M54 80Q60 76 66 80" stroke="${INK}" stroke-width="2.800" fill="none" stroke-linecap="round"/>` : `<path d="M60 73v3Q55 81 51 77M60 76Q65 81 69 77" stroke="${INK}" stroke-width="2.800" fill="none" stroke-linecap="round"/>`;
  return `<g class="wing"><path d="M82 104Q110 108 116 84Q119 66 106 62Q112 80 98 86Q88 90 80 92z" fill="#e4eef2"/><path d="M106 62Q119 66 116 84Q113 72 104 72Q109 68 106 62z" fill="#a9c3cf"/></g>
  <path d="M34 118Q28 86 60 84Q92 86 86 118z" fill="#f4f9fa"/><path d="M86 118Q90 96 74 87Q82 104 70 118z" fill="#d5e3e9"/>
  <path d="M46 118v-9M74 118v-9" stroke="#c2d5dd" stroke-width="3" stroke-linecap="round"/>
  <path d="M27 48Q16 14 25 9Q41 13 52 30z" fill="#eef5f7"/><path d="M93 48Q104 14 95 9Q79 13 68 30z" fill="#d5e3e9"/>
  <path d="M30 38Q24 20 28 17Q38 21 44 31z" fill="#f4a896"/><path d="M90 38Q96 20 92 17Q82 21 76 31z" fill="#e59483"/>
  <path d="M60 24Q92 24 97 54Q108 62 96 68Q86 88 60 90Q34 88 24 68Q12 62 23 54Q28 24 60 24z" fill="#fbfdfd"/>
  <path d="M97 54Q108 62 96 68Q86 88 60 90Q48 89 40 85Q82 84 86 36Q95 43 97 54z" fill="#dfeaee"/>
  <path d="M60 60Q76 60 78 74Q70 86 60 86Q50 86 42 74Q44 60 60 60z" fill="#fff"/>
  ${cheeks(33, 87, 66)}${eyes(m, 43, 77, 54, 6.4)}
  <path d="M53 66Q60 62 67 66Q66 73 60 74Q54 73 53 66z" fill="${INK}"/><path d="M57 67q2-1 4-.600" stroke="#6b8a96" stroke-width="2" stroke-linecap="round"/>${mouth}
  ${wear(o, 60, 24, 70, 92).front}`;
}

export function mascotSvg(id: CompanionId, mood: Mood = 'ruhig', outfit: string | null = null): string {
  const body = id === 'nuri' ? nuri(mood, outfit) : id === 'fips' ? fips(mood, outfit) : pip(mood, outfit);
  return `<svg class="masc masc-${id} m-${mood}" viewBox="-2 -4 124 126" aria-hidden="true">${body}</svg>`;
}

/** Begleiter mit Sprechblase */
export function says(p: Profile, text: string | Node | (string | Node)[], mood: Mood = 'ruhig', cls = ''): HTMLElement {
  const c = companion(p);
  return h('div', { class: 'says ' + cls },
    h('span', { class: 'who', html: mascotSvg(c.id, mood, p.outfit), title: `${c.name}, ${c.tier}` }),
    h('div', { class: 'bubble' }, h('span', { class: 'sr-only' }, `${c.name} sagt: `), text));
}
/** Text und Mimik einer vorhandenen Sprechblase austauschen */
export function resay(el: HTMLElement, p: Profile, text: string | Node | (string | Node)[], mood: Mood = 'ruhig'): void {
  const n = says(p, text, mood);
  el.replaceChildren(...n.childNodes);
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Begrüßung: je nach Tageszeit und Abstand – nach einer Pause freundlich, ohne Vorwurf */
export function greeting(p: Profile, away: number | null, hour = new Date().getHours()): { text: string; mood: Mood } {
  if (away === null) return { text: `Hallo ${p.name}! ${companion(p).hallo} Kommst du mit auf Weltreise?`, mood: 'froh' };
  if (away >= 4) return { text: pick([`Schön, dass du da bist, ${p.name}! Dein Reisepass liegt noch genau da, wo du ihn hingelegt hast.`, `Hallo ${p.name}! Pausen gehören zum Reisen. Wir machen einfach weiter.`]), mood: 'froh' };
  if (hour < 5 || hour >= 22) return { text: `Oh, so spät noch wach, ${p.name}? Eine kleine Runde – oder lieber morgen ausgeschlafen?`, mood: 'schlaeft' };
  return { text: pick([`Hallo ${p.name}! Wohin heute?`, `Da bist du ja! Such dir aus, worauf du Lust hast.`, `${hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend'}, ${p.name}! Ich hab schon gepackt.`]), mood: 'ruhig' };
}

/** Rückmeldungen: beschreiben, was gelungen ist, statt nur zu loben */
export const cheer = {
  right: () => pick(['Genau!', 'Stimmt!', 'Gefunden!', 'Das sitzt!', 'Richtig!']),
  almost: () => pick(['Ganz knapp!', 'Fast!', 'Beinahe!']),
  wrong: () => pick(['Noch nicht – schau mal:', 'Gut geraten! So ist es:', 'Das merken wir uns:', 'Hoppla, knifflig:']),
};
