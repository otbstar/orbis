# ORBIS 0.4.0

Learn geography with a 3D globe – on a world journey, with puzzles, experiments and companions.
Runs fully offline in the browser, no account, no tracking. The game is in German.

## Download

Ready-made package: **Releases → latest version → `orbis-X.Y.Z.zip`** (https://github.com/otbstar/orbis/releases/latest).
Unzip and double-click `ORBIS.html`. The ZIP also contains `LIESMICH.txt` (German read-me), `CHANGELOG.md` and `QUELLEN.md` (sources and licences).
The package is built automatically for every version tag (see “Publishing a new version”).

## Playing

**Double-click `ORBIS.html`** (identical to `dist/index.html`). The `index.html` in the root folder is only the source template for the build and does not run directly. It is a single file (≈ 6.7 MB) with everything inside – globe, maps, data.
Runs in every current browser with WebGL (Chrome, Edge, Firefox, Safari), also on tablets.

- Progress is stored in the browser (IndexedDB) – per browser and per device.
  To back up or move: *Einstellungen → Sichern (Export)* / *Wiederherstellen (Import)*.
- Several players: click the profile at the top right.
- Soft background music (generated in the browser) starts with the first click; turn it off with the speaker button at the top, set the volume in *Einstellungen*.

### Keyboard

| Key | Action |
|---|---|
| `M` | Globe ↔ flat map (Equal Earth) |
| `D` | Light ↔ dark |
| Arrow keys, `+`/`−` | Rotate/zoom the globe (select the globe with Tab first) |
| `Enter` on the globe | Pick the centre (crosshair) – in search games, puzzle and world lab |
| `1`–`6` | Choose an answer (multiple choice) |
| `Space`, `1`/`2`/`3` | Flip the card, rate yourself (flashcards) |
| `Enter` | Check / next |
| `Esc` | End the round |

## Development

Requirement: Node.js 20+ (tested with 22).

```bash
npm install
npm run dev        # development server with live reload
npm run build      # creates dist/index.html (a single file, offline)
npm test           # unit tests (answer checking, learning curve, data pack, projections)
npm run typecheck
npm run smoke      # browser tests with Playwright: smoke test, features, hands-on games,
                   # start page, hidden layers, map mode, background music (needs Playwright/Chromium)
node tests/features.mjs shots   # single browser test, screenshots into shots/
```

### Regenerating the data (only needed for data updates)

The raw data is not in the repo. Download into a sibling folder `../dl`:

- Natural Earth 5.1.2 GeoJSON (`ne_10m_admin_0_countries_deu`, `ne_10m_populated_places`, `ne_50m_lakes`) from
  `https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson`
- `earth-topology.png`, `earth-blue-marble.jpg`, `earth-night.jpg` from `https://github.com/vasturiano/three-globe/tree/master/example/img`

```bash
npm run data:geo   # TopoJSON in three levels of detail (mapshaper)
npm run data:tex   # raster layers (Python 3 + numpy, scipy, pillow)
npm run data:check # schema and fact check of the country pack
node scripts/build-flags.mjs     # bundle flags from flag-icons (after npm install)
```

`npm run data:seed` created the country pack once. **Since then `data/packs/laender-hauptstaedte.json`
is the source of truth** and is maintained by hand (do not seed again, or corrections are lost).

## Publishing a new version

1. Bump the version in `package.json`, add a section `## [X.Y.Z]` to `CHANGELOG.md`.
2. Commit and push the tag `vX.Y.Z`. GitHub builds, checks and publishes `orbis-X.Y.Z.zip`.
3. To (re)build the package for an older version: put the tag `release/vX.Y.Z` on the current state and push it.
   The release notes are then taken from the current changelog. The tag deletes itself after success; if it stays,
   the run failed. Errors are shown in plain text on the run's summary page under *Actions → Release*.

Packaging locally (Linux/Git Bash, after `npm run build`): `tools/package.sh . vX.Y.Z out`

## Structure

```
data/packs/              topic packs (JSON, versioned) – new packs without code changes, as long as the question types fit
src/globe/               WebGL globe (Three.js): sphere ↔ Equal Earth via shader, lines, picking, labels
src/game/                logic without UI: answer checking, Leitner, cards/distractors, rounds, profiles/storage
src/ui/                  user interface (no framework): app, quiz round, hands-on games, dialogs, sounds
src/data/geo, src/data/tex  generated geo and raster data
scripts/                 data pipeline
tests/                   Vitest unit tests + Playwright browser tests
tools/package.sh         release package (used by .github/workflows/release.yml)
```

Licences and sources: see `BERICHT.md` (German project report), section 4, or `QUELLEN.md` in the download.
