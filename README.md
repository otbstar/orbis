# ORBIS 0.3.0

Geografie lernen mit einem 3D-Globus – auf Weltreise, mit Puzzle, Versuchen und Begleitern.
Läuft komplett offline im Browser, ohne Konto, ohne Tracking.

## Spielen

**`ORBIS.html` doppelklicken** (identisch mit `dist/index.html`). Die `index.html` im Hauptordner ist nur die Quell-Vorlage für den Build und läuft nicht direkt. Das ist eine einzige Datei (≈ 6,7 MB) mit allem drin – Globus, Karten, Daten.
Läuft in jedem aktuellen Browser mit WebGL (Chrome, Edge, Firefox, Safari), auch auf dem Tablet.

- Fortschritt wird im Browser gespeichert (IndexedDB) – pro Browser und pro Gerät.
  Zum Sichern oder Umziehen: *Einstellungen → Sichern (Export)* / *Wiederherstellen (Import)*.
- Mehrere Spieler: oben rechts auf das Profil klicken.

### Tastatur

| Taste | Wirkung |
|---|---|
| `M` | Globus ↔ flache Karte (Equal Earth) |
| `D` | Hell ↔ Dunkel |
| Pfeiltasten, `+`/`−` | Globus drehen/zoomen (Globus vorher mit Tab anwählen) |
| `Enter` auf dem Globus | Mitte (Fadenkreuz) wählen – in Suchspielen, Puzzle und Weltlabor |
| `1`–`6` | Antwort wählen (Auswahl) |
| `Leertaste`, `1`/`2`/`3` | Karte umdrehen, selbst bewerten (Karteikarten) |
| `Enter` | Prüfen / Weiter |
| `Esc` | Runde beenden |

## Entwickeln

Voraussetzung: Node.js 20+ (getestet mit 22).

```bash
npm install
npm run dev        # Entwicklungsserver mit Live-Reload
npm run build      # erzeugt dist/index.html (eine Datei, offline)
npm test           # Unit-Tests (Antwortprüfung, Lernkurve, Datenpaket, Projektionen)
npm run typecheck
npm run smoke      # Browser-Rauchtest mit Playwright + Screenshots (braucht Playwright/Chromium)
node tests/features.mjs shots   # Browser-Test aller Spielmodi und Extras
node tests/mitmach.mjs shots    # Browser-Test der Weltreise und Mitmach-Spiele
```

### Daten neu erzeugen (nur nötig bei Datenupdates)

Die Rohdaten liegen nicht im Repo. In einen Nachbarordner `../dl` laden:

- Natural Earth 5.1.2 GeoJSON (`ne_10m_admin_0_countries_deu`, `ne_10m_populated_places`, `ne_50m_lakes`) von
  `https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson`
- `earth-topology.png`, `earth-blue-marble.jpg`, `earth-night.jpg` aus `https://github.com/vasturiano/three-globe/tree/master/example/img`

```bash
npm run data:geo   # TopoJSON in drei Detailstufen (mapshaper)
npm run data:tex   # Rasterebenen (Python 3 + numpy, scipy, pillow)
npm run data:check # Schema- und Faktenprüfung des Länderpakets
node scripts/build-flags.mjs     # Flaggen aus flag-icons bündeln (nach npm install)
```

`npm run data:seed` hat das Länderpaket einmalig erzeugt. **Danach ist `data/packs/laender-hauptstaedte.json`
die Quelle der Wahrheit** und wird von Hand gepflegt (nicht erneut seeden, sonst gehen Korrekturen verloren).

## Aufbau

```
data/packs/              Themenpakete (JSON, versioniert) – neue Pakete ohne Codeänderung, sofern Abfragetypen passen
src/globe/               WebGL-Globus (Three.js): Kugel ↔ Equal Earth per Shader, Linien, Picking, Beschriftungen
src/game/                Logik ohne Oberfläche: Antwortprüfung, Leitner, Karten/Ablenker, Runden, Profile/Speicher
src/ui/                  Oberfläche (ohne Framework): App, Spielrunde, Dialoge, Klänge
src/data/geo, src/data/tex  erzeugte Geo- und Rasterdaten
scripts/                 Datenpipeline
tests/                   Vitest + Playwright-Rauchtest
```

Lizenzen und Quellen: siehe `BERICHT.md`, Abschnitt 4.
