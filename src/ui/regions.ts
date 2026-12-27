import type { RegionId } from '../game/types';

export const REGIONS: { id: RegionId; name: string; lon: number; lat: number; zoom: number }[] = [
  { id: 'welt', name: 'Welt', lon: 10, lat: 22, zoom: 1 },
  { id: 'europa', name: 'Europa', lon: 15, lat: 52, zoom: 3.3 },
  { id: 'nordamerika', name: 'Nordamerika', lon: -100, lat: 45, zoom: 1.9 },
  { id: 'mittelamerika', name: 'Mittelamerika & Karibik', lon: -78, lat: 16, zoom: 3.2 },
  { id: 'suedamerika', name: 'Südamerika', lon: -60, lat: -20, zoom: 1.9 },
  { id: 'afrika', name: 'Afrika', lon: 18, lat: 2, zoom: 1.8 },
  { id: 'nahost', name: 'Naher Osten', lon: 45, lat: 28, zoom: 3.1 },
  { id: 'asien', name: 'Asien', lon: 92, lat: 32, zoom: 1.6 },
  { id: 'ozeanien', name: 'Ozeanien', lon: 150, lat: -15, zoom: 1.7 },
  { id: 'arktis', name: 'Arktis', lon: 0, lat: 82, zoom: 1.6 },
  { id: 'antarktis', name: 'Antarktis', lon: 0, lat: -82, zoom: 1.6 },
];

export const REGION_NAME: Record<string, string> = Object.fromEntries(REGIONS.map(r => [r.id, r.name]));
