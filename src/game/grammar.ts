// Deutsche Ländernamen im Satz: Artikel, Fälle, Ein-/Mehrzahl („von der Ukraine“, „die Niederlande haben“).
import type { PackItem } from './types';

type G = { nom: string; dat: string; acc: string; pl?: boolean };
const f = (n: string, d = n): G => ({ nom: `die ${n}`, dat: `der ${d}`, acc: `die ${n}` });
const m = (n: string): G => ({ nom: `der ${n}`, dat: `dem ${n}`, acc: `den ${n}` });
const pl = (n: string, d = n): G => ({ nom: `die ${n}`, dat: `den ${d}`, acc: `die ${n}`, pl: true });

const SPECIAL: Record<string, G> = {
  UKR: f('Ukraine'), TUR: f('Türkei'), CHE: f('Schweiz'), SVK: f('Slowakei'), MNG: f('Mongolei'), ESH: f('Westsahara'), VAT: f('Vatikanstadt'),
  MDA: f('Republik Moldau'), COG: f('Republik Kongo'),
  COD: f('Demokratische Republik Kongo', 'Demokratischen Republik Kongo'), DOM: f('Dominikanische Republik', 'Dominikanischen Republik'), CAF: f('Zentralafrikanische Republik', 'Zentralafrikanischen Republik'),
  IRN: m('Iran'), IRQ: m('Irak'), YEM: m('Jemen'), LBN: m('Libanon'), SDN: m('Sudan'), SSD: m('Südsudan'), TCD: m('Tschad'), KOS: m('Kosovo'),
  NLD: pl('Niederlande', 'Niederlanden'), USA: pl('Vereinigten Staaten'), ARE: pl('Vereinigten Arabischen Emirate', 'Vereinigten Arabischen Emiraten'), PHL: pl('Philippinen'),
  MDV: pl('Malediven'), SYC: pl('Seychellen'), COM: pl('Komoren'), BHS: pl('Bahamas'), MHL: pl('Marshallinseln'), SLB: pl('Salomonen'), PSE: pl('Palästinensischen Gebiete', 'Palästinensischen Gebieten'),
  VCT: { nom: 'St. Vincent und die Grenadinen', dat: 'St. Vincent und den Grenadinen', acc: 'St. Vincent und die Grenadinen', pl: true },
  GBR: { nom: 'das Vereinigte Königreich', dat: 'dem Vereinigten Königreich', acc: 'das Vereinigte Königreich' },
};
type Item = Pick<PackItem, 'id' | 'name'>;
const plain = (i: Item): G => ({ nom: i.name.de, dat: i.name.de, acc: i.name.de });
const g = (i: Item): G => SPECIAL[i.id] ?? plain(i);

export const nom = (i: Item): string => g(i).nom;
export const Nom = (i: Item): string => { const s = g(i).nom; return s[0].toUpperCase() + s.slice(1); };
export const dat = (i: Item): string => g(i).dat;
export const acc = (i: Item): string => g(i).acc;
export const isPlural = (i: Item): boolean => !!g(i).pl;
/** „nach Frankreich“, „in die Schweiz“ */
export const nach = (i: Item): string => SPECIAL[i.id] && i.id !== 'VCT' ? `in ${g(i).acc}` : `nach ${i.name.de}`;
/** „in Frankreich“, „in der Schweiz“, „im Iran“ */
export const inn = (i: Item): string => { const d = g(i).dat; return d.startsWith('dem ') ? `im ${d.slice(4)}` : SPECIAL[i.id] && isPlural(i) && ['PHL', 'MDV', 'SYC', 'COM', 'BHS', 'MHL', 'SLB'].includes(i.id) ? `auf ${d}` : `in ${d}`; };
/** „von der Ukraine“, „vom Iran“ */
export const von = (i: Item): string => { const d = g(i).dat; return d.startsWith('dem ') ? `vom ${d.slice(4)}` : `von ${d}`; };
/** „zur Ukraine“, „zum Iran“, „zu Frankreich“ */
export const zu = (i: Item): string => { const d = g(i).dat; return d.startsWith('dem ') ? `zum ${d.slice(4)}` : d.startsWith('der ') ? `zur ${d.slice(4)}` : `zu ${d}`; };

const VERBS: Record<string, string> = { hat: 'haben', ist: 'sind', liegt: 'liegen', grenzt: 'grenzen', reicht: 'reichen', gehört: 'gehören', heißt: 'heißen' };
export const verb = (i: Item, v: string): string => isPlural(i) ? VERBS[v] ?? v : v;
