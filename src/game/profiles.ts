// Spielerprofile: Speicherung in IndexedDB, Export/Import als JSON, Serie (Streak) mit Frostschutz.
import type { Profile, ProfileStats, StufeId } from './types';
import { newState } from './leitner';

const DB = 'orbis';
const STORE = 'profiles';
const META = 'meta';

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.result.createObjectStore(META);
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { dbp = null; };
      db.onversionchange = () => { db.close(); dbp = null; };
      res(db);
    };
    r.onerror = () => rej(r.error);
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error ?? new Error('Speichervorgang abgebrochen'));
  });
}

/** Fallback, falls IndexedDB nicht verfügbar ist (z. B. manche Privat-Modi): nur im Speicher. */
const memory = new Map<string, Profile>();
let memMeta: string | null = null;
let useMemory = false;

export async function loadProfiles(): Promise<Profile[]> {
  try {
    const all = (await tx<Profile[]>(STORE, 'readonly', s => s.getAll())) ?? [];
    return all.map(migrate).sort((a, b) => a.created - b.created);
  } catch {
    useMemory = true;
    return [...memory.values()];
  }
}

export async function saveProfile(p: Profile): Promise<void> {
  if (useMemory) { memory.set(p.id, p); return; }
  await tx(STORE, 'readwrite', s => { s.put(p); });
}

export async function deleteProfile(id: string): Promise<void> {
  if (useMemory) { memory.delete(id); return; }
  await tx(STORE, 'readwrite', s => { s.delete(id); });
}

export async function getActiveId(): Promise<string | null> {
  if (useMemory) return memMeta;
  try { return ((await tx<string>(META, 'readonly', s => s.get('active'))) as string) ?? null; } catch { return memMeta; }
}

export async function setActiveId(id: string): Promise<void> {
  memMeta = id;
  if (useMemory) return;
  await tx(META, 'readwrite', s => { s.put(id, 'active'); });
}

export function storageIsVolatile(): boolean { return useMemory; }

const COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

export function createProfile(name: string, stufe: StufeId, idx = 0): Profile {
  return migrate({
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name.trim() || 'Spieler',
    color: COLORS[idx % COLORS.length],
    stufe,
    created: Date.now(),
    xp: 0,
    streak: { count: 0, lastDay: '', freezes: 1, best: 0 },
    settings: { palette: 'standard', sound: true, effects: true, theme: 'auto', includeSpecial: false, timer: true, speak: stufe === 'entdecker', daynight: false, buddy: true, mapForSearch: true, ambient: true, ambientVol: 0.5 },
    progress: {},
    history: [],
    badges: {},
    stats: emptyStats(),
    daily: {},
    journey: {}, passport: {}, days: [], weekGoal: 3, companion: 'pip', outfit: null,
  } as unknown as Profile);
}

/** Ergänzt fehlende Felder älterer Speicherstände. */
export function migrate(p: Profile): Profile {
  p.settings = Object.assign({ palette: 'standard', sound: true, effects: true, theme: 'auto', includeSpecial: false, timer: true, speak: false, daynight: false, buddy: true, mapForSearch: true, ambient: true, ambientVol: 0.5 }, p.settings ?? {});
  if (typeof p.settings.ambientVol !== 'number' || !(p.settings.ambientVol >= 0 && p.settings.ambientVol <= 1)) p.settings.ambientVol = 0.5;
  p.streak = Object.assign({ count: 0, lastDay: '', freezes: 1, best: 0 }, p.streak ?? {});
  p.progress ??= {};
  for (const [k, st] of Object.entries(p.progress)) {
    if (!st || typeof st !== 'object') { delete p.progress[k]; continue; }
    p.progress[k] = { ...newState(), ...st, log: Array.isArray(st.log) ? st.log.filter(l => l && isFinite(l.t) && l.g >= 1 && l.g <= 4) : [] };
    const c = p.progress[k];
    for (const f of ['box', 'due', 'seen', 'right', 'wrong', 'last'] as const) { const n = Number(c[f]); c[f] = Number.isFinite(n) ? n : 0; }
    c.box = Math.max(0, Math.min(5, Math.round(c.box)));
  }
  const st = p.settings as unknown as Record<string, unknown>;
  if (st.palette !== 'standard' && st.palette !== 'farbenblind') st.palette = 'standard';
  if (st.theme !== 'auto' && st.theme !== 'hell' && st.theme !== 'dunkel') st.theme = 'auto';
  for (const b of ['sound', 'effects', 'includeSpecial', 'timer', 'buddy']) st[b] = st[b] !== false;
  st.speak = st.speak === true;
  st.daynight = st.daynight === true;
  st.includeSpecial = (p.settings as any).includeSpecial === true;
  p.history = Array.isArray(p.history) ? p.history : [];
  p.badges = p.badges && typeof p.badges === 'object' ? p.badges : {};
  p.daily = p.daily && typeof p.daily === 'object' ? p.daily : {};
  // 0.3: Reisetage, Reisepass, Begleiter – aus dem alten Stand ableiten, damit niemand bei null anfängt
  const nums = (o: unknown): Record<string, number> => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v as number) && (v as number) > 0)) as Record<string, number>;
  if (!Array.isArray(p.days)) p.days = [...new Set(p.history.filter(x => x && Number.isFinite(x.t) && x.total > 0).map(x => dayKey(new Date(x.t))))].sort();
  p.days = [...new Set(p.days.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  if (!p.passport || typeof p.passport !== 'object') {
    p.passport = {};
    for (const [k, c] of Object.entries(p.progress)) { const id = k.split(':')[1]; if (id && c.right > 0) p.passport[id] ??= c.last || Date.now(); }
  }
  p.passport = nums(p.passport);
  p.journey = nums(p.journey);
  p.weekGoal = Math.max(1, Math.min(7, Math.round(Number(p.weekGoal)) || 3));
  if (!['pip', 'nuri', 'fips'].includes(p.companion)) p.companion = 'pip';
  p.outfit = typeof p.outfit === 'string' ? p.outfit : null;
  const s0 = emptyStats();
  const s1 = (p.stats ?? {}) as Partial<ProfileStats>;
  p.stats = { ...s0, ...s1 };
  for (const k of ['answers', 'correct', 'perfectRounds', 'rounds', 'detective', 'flights', 'duels', 'trueSize', 'puzzles', 'trips', 'checks', 'quests'] as const) if (!Number.isFinite(Number(p.stats[k]))) p.stats[k] = 0;
  for (const k of ['volcanoes', 'landmarks', 'labs'] as const) if (!Array.isArray(p.stats[k])) p.stats[k] = [];
  p.xp = Number.isFinite(Number(p.xp)) ? Math.max(0, Number(p.xp)) : 0;
  p.created = Number.isFinite(Number(p.created)) ? Number(p.created) : Date.now();
  if (typeof p.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.color)) p.color = '#3b82f6';
  if (!['entdecker', 'fortgeschritten', 'profi', 'weltmeister'].includes(p.stufe)) p.stufe = 'fortgeschritten';
  p.name = String(p.name).slice(0, 24);
  return p;
}

export function emptyStats(): ProfileStats {
  return { answers: 0, correct: 0, perfectRounds: 0, rounds: 0, volcanoes: [], landmarks: [], detective: 0, flights: 0, duels: 0, trueSize: 0, puzzles: 0, trips: 0, checks: 0, quests: 0, labs: [] };
}

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(a: string, b: string): number {
  const pa = new Date(a + 'T12:00:00'), pb = new Date(b + 'T12:00:00');
  return Math.round((pb.getTime() - pa.getTime()) / 86_400_000);
}

/**
 * Serie fortschreiben, wenn heute gespielt wurde. Ein ausgelassener Tag wird durch Frostschutz
 * überbrückt (1 Frostschutz, aufgefüllt nach je 7 Tagen Serie). Keine Strafen darüber hinaus.
 * @returns 'neu' | 'weiter' | 'frost' | 'gleich' | 'reset'
 */
export function touchStreak(p: Profile, today = dayKey()): string {
  const s = p.streak;
  if (s.lastDay === today) return 'gleich';
  let res: string;
  if (!s.lastDay) { s.count = 1; res = 'neu'; }
  else {
    const gap = daysBetween(s.lastDay, today);
    if (gap === 1) { s.count++; res = 'weiter'; }
    else if (gap === 2 && s.freezes > 0) { s.freezes--; s.count++; res = 'frost'; }
    else { s.count = 1; res = 'reset'; }
  }
  s.lastDay = today;
  if (s.count % 7 === 0) s.freezes = Math.min(2, s.freezes + 1);
  s.best = Math.max(s.best, s.count);
  return res;
}

export interface ExportFile { app: 'orbis'; format: 1; exported: string; profiles: Profile[] }

export function exportJson(profiles: Profile[]): string {
  const f: ExportFile = { app: 'orbis', format: 1, exported: new Date().toISOString(), profiles };
  return JSON.stringify(f, null, 1);
}

export function parseImport(text: string): Profile[] {
  const f = JSON.parse(text) as ExportFile;
  if (f.app !== 'orbis' || !Array.isArray(f.profiles)) throw new Error('Keine ORBIS-Sicherungsdatei.');
  return f.profiles.map(p => {
    if (typeof p.id !== 'string' || typeof p.name !== 'string') throw new Error('Profil unvollständig.');
    return migrate(p);
  });
}
