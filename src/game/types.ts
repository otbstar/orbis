// Gemeinsame Typen für Themenpakete, Karten, Profile.

export type Lang = 'de' | 'en';
export type I18n = { de: string; en: string };

export type RegionId =
  | 'welt' | 'europa' | 'nordamerika' | 'mittelamerika' | 'suedamerika'
  | 'afrika' | 'nahost' | 'asien' | 'ozeanien' | 'arktis' | 'antarktis';

export type ItemStatus = 'un' | 'observer' | 'disputed' | 'territory';

export interface Capital {
  name: I18n;
  alt: string[];
  lat: number;
  lon: number;
  role?: string;
}

/** Ein Lernobjekt eines Pakets (hier: ein Land). Weitere Pakete erweitern `type`. */
export interface PackItem {
  id: string;
  type: 'country';
  geoId: string;
  name: I18n;
  alt: string[];
  capitals: Capital[];
  hints?: Record<string, string>;
  status: ItemStatus;
  regions: RegionId[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  label: [number, number];
  facts: { population?: number; populationYear?: number };
  note?: string;
  /** ISO-3166-1 Alpha-2 (für Flaggen) */
  iso2?: string;
  /** „Wusstest du?“-Fakten für Kinder */
  trivia?: string[];
}

export interface Pack {
  schema: 1;
  id: string;
  version: string;
  title: I18n;
  sources: string[];
  items: PackItem[];
}

/** Abfragerichtungen einer Karte. */
export type Direction =
  | 'c2k'   // Land -> Hauptstadt
  | 'k2c'   // Hauptstadt -> Land
  | 'loc'   // Name -> auf dem Globus zeigen
  | 'name'  // markiertes Land -> Name
  | 'f2c'   // Flagge -> Land
  | 'c2f';  // Land -> Flagge

export interface Card {
  id: string;          // `${packId}:${itemId}:${dir}`
  packId: string;
  item: PackItem;
  dir: Direction;
  difficulty: number;
}

export type Verdict = 'correct' | 'almost' | 'wrong';

/** Selbstbewertung/Ergebnis; Note 1..4 wie bei FSRS (Again, Hard, Good, Easy). */
export type Grade = 1 | 2 | 3 | 4;

export interface ReviewLog { t: number; g: Grade }

export interface CardState {
  box: number;         // 0 = neu, 1..5 Leitner-Kästen
  due: number;         // Zeitstempel ms, ab wann wieder fällig
  seen: number;
  right: number;
  wrong: number;
  last: number;        // letzter Abfragezeitpunkt
  log: ReviewLog[];    // für späteren FSRS-Umstieg (max. 50 Einträge)
}

export type StufeId = 'entdecker' | 'fortgeschritten' | 'profi' | 'weltmeister';

export interface ProfileSettings {
  palette: 'standard' | 'farbenblind';
  sound: boolean;
  effects: boolean;
  theme: 'auto' | 'hell' | 'dunkel';
  includeSpecial: boolean;
  timer: boolean;
  /** Fragen vorlesen (Web Speech, offline mit Systemstimmen) */
  speak: boolean;
  /** Begleiter anzeigen */
  buddy: boolean;
  /** Tag-Nacht-Grenze live */
  daynight: boolean;
  /** Weltweite Suchaufgaben (Schatzsuche) auf der flachen Karte (0.3.3) */
  mapForSearch: boolean;
  /** Sanftes Hintergrund-Geklimper (0.4.0) */
  ambient: boolean;
  /** Lautstärke des Geklimpers 0..1 */
  ambientVol: number;
}

export interface SessionResult { t: number; mode: string; total: number; right: number }

export interface Profile {
  id: string;
  name: string;
  color: string;
  stufe: StufeId;
  created: number;
  xp: number;
  streak: { count: number; lastDay: string; freezes: number; best: number };
  settings: ProfileSettings;
  progress: Record<string, CardState>;
  history: SessionResult[];
  /** Abzeichen: Kennung -> Zeitpunkt */
  badges: Record<string, number>;
  /** Zähler für Abzeichen und Statistik */
  stats: ProfileStats;
  /** Tageschallenge: Datum -> Punkte */
  daily: Record<string, { score: number; total: number; t: number }>;
  /** Weltreise: `etappe:station` -> Zeitpunkt */
  journey: Record<string, number>;
  /** Reisepass: Land -> Zeitpunkt des Stempels */
  passport: Record<string, number>;
  /** Tage, an denen gespielt wurde (JJJJ-MM-TT) – geht nie verloren */
  days: string[];
  /** Selbst gewähltes Wochenziel in Tagen */
  weekGoal: number;
  companion: CompanionId;
  outfit: string | null;
  /** Einstufungstest gemacht */
  placed?: { t: number; level: number };
}

export type CompanionId = 'pip' | 'nuri' | 'fips';

export interface ProfileStats {
  puzzles: number;
  trips: number;
  checks: number;
  quests: number;
  labs: string[];
  answers: number;
  correct: number;
  perfectRounds: number;
  rounds: number;
  volcanoes: string[];
  landmarks: string[];
  detective: number;
  flights: number;
  duels: number;
  trueSize: number;
}
