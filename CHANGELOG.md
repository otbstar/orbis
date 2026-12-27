# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning follows SemVer.
The game itself is in German; German names of game features are given in quotes.

## [Unreleased]

### Added
- README with screenshots of the current version. They are generated on GitHub from the browser tests (workflow `screenshots.yml`, triggered by a tag `shots/…`; `tools/screenshots.mjs` picks and compresses the images).

## [0.4.0] – 2026-12-27

### Added
- **Soft background music, generated in the browser** (no audio files, no licence questions): a gentle glockenspiel/kalimba melody over soft strings and a quiet bass, chord progression C – Am – F – G. The melody keeps a steady pulse (eighth-note grid, tempo 60) and follows the strings: chord tones on the strong beats, occasional passing tones in between. It never repeats exactly.
- Plays already on the start page from the first click or key press (browsers do not allow sound earlier). During questions and hands-on games it gets quieter and sparser; it pauses while the tab is hidden.
- Speaker button in the top bar (music on/off); switch and volume slider in the settings, also before the first profile. New settings carry over into a new profile; existing profiles get music on at 50 %.
- Tests: unit tests for rhythm and harmony (`tests/klimper.test.ts`), browser test `tests/klang.mjs` (start after the first click, button, settings, quieter during exercises, levels without clipping).

## [0.3.3] – 2026-12-27

### Added
- **Map mode for world-wide searches:** the treasure hunt („Schatzsuche“) switches to the flat map, so the whole world is visible at once without rotating the globe, and returns to the globe afterwards. It stays flat if the map was flat already, and does not jump back if the player switched to the globe during the hunt. Can be turned off in the settings („Suchaufgaben auf der flachen Karte“, on by default, also for existing profiles).
- Browser test `tests/karte.mjs` (part of `npm run smoke`).

### Changed
- README, changelog and release notes are now in English. The game, its help texts and `LIESMICH.txt` in the download stay German.
- Re-running a release for an older version (`release/vX.Y.Z`) now takes the release notes from the current changelog.

## [0.3.2] – 2026-12-27

### Fixed
- **Exercises no longer give away the answer through active map layers:** in „Stimmt das?“ (true or false), capitals are hidden for claims about capitals. In the treasure hunt, country names (including the tooltip of small states) are hidden for “country starts with …”, and capitals for “capital starts with …”. A short note says what is hidden; afterwards the player's own layers apply again. Quiz rounds, puzzle and country trip already hid names and capitals.

### Added
- Browser test `tests/verdeckt.mjs` (part of `npm run smoke`).

## [0.3.1] – 2026-12-27

### Fixed
- **Start page before the first profile:** some buttons at the top did nothing or led nowhere. Now the ORBIS logo leads to the welcome screen, the layers menu opens (without knowledge globe and day/night, which need a profile), light/dark shows its icon and switches (also key D), and the gear shows design, restore and “About ORBIS”. The empty profile button only appears once a profile exists. The chosen design carries over into the new profile.

### Added
- Browser test `tests/start.mjs` for the start page without a profile (part of `npm run smoke`).
- **Ready-made download on GitHub:** every version tag builds ORBIS, checks it (type check, unit tests) and puts `orbis-X.Y.Z.zip` with a checksum on the release page (`.github/workflows/release.yml`, `tools/package.sh`).

## [0.3.0] – 2026-12-22

### Added
- **World journey** („Weltreise“): 16 stages with 4 stations each (look around, puzzle, country trip or true/false, finale). Always one clear next step, nothing locked; the stages are pins on the globe.
- **Three companions** (original drawings, real long-distance travellers): Pip (Arctic tern), Nuri (sea turtle), Fips (Arctic fox) – with facial expressions, travel outfits and texts without reproach; can be turned off.
- **Hands-on games**: drag-and-drop country puzzle, country trip from neighbour to neighbour, „Stimmt das?“ (the companion makes mistakes, the child corrects), treasure hunt with many correct answers, world lab (place the sun, country scales, hole through the earth, shortest route).
- **Passport** with a stamp per country, **travel days** and a self-chosen **weekly goal**; 7 new badges (35).
- **Design**: morning sky/starry night, atlas colours with relief, floating panel, new fonts, crisp outlines (vector layer).
- Globe usable by keyboard (crosshair + Enter) in all hands-on games.

### Changed
- New start page; the previous quiz types are under „Eigene Runde“ (custom round).
- Instead of a daily streak that can break, travel days count and are never lost. Old profiles are migrated.
- Feedback on mistakes explains instead of just saying “Unfortunately not”.

### Fixed
- Articles and cases with country names (e.g. „Hauptstadt der Ukraine“, „Wo liegen die Niederlande?“).
- South Sudan counted as coastal; the borders Syria–Israel, Zambia–Botswana and Italy–Vatican City were missing; areas of small island states were far too small.
- Much faster country detection along flight routes (pre-check with bounding boxes).

## [0.2.0] – 2026-10-30

### Added
- **Daily challenge**: the same 10 questions every day for all profiles, one attempt per day, family leaderboard.
- **Placement test** (15 adaptive questions): suggests a level and pre-sorts things known for sure into box 2; also right when creating a profile.
- **„Wusstest du?“** (did you know?): two child-friendly, checked facts per country – after each answer and in the country info.
- **Flags** for all 198 countries: new questions “flag → country” and “country → flag” (flashcards, multiple choice, typing).
- **Detective / Who am I?**: hints one after another; the earlier you guess, the more points.
- **Flight**: a plane flies along the great-circle route – which country does it cross?
- **Duel** for two on one device, each with questions matching their own level.
- **Badges** (28) with an album and statistics.
- **True size**: drag countries across the globe with their true area (Greenland at the equator!).
- **Live day and night** with city lights on the night side, subsolar point and sun simulator (time of day, 20 March / 21 June / 23 September / 21 December).
- **Landmarks and animals**: 32 clickable points with facts (Eiffel Tower, pyramids, emperor penguins, pandas …).
- **Read aloud**: questions and hints spoken with the device's voice (on by default for the „Entdecker“ level).

### Fixed
- Highlights on the globe sometimes stayed visible after being cleared (canvas now CPU-backed).

## [0.1.3] – 2026-10-29

### Added
- **Drifting clouds**: a cloud layer above the globe that moves with the real wind belts (trade winds westwards, westerlies eastwards); fades out when zooming in and during questions.
- **Waves**: moving light reflections on seas and large lakes.
- **Glowing volcanoes**: 20 well-known active volcanoes (Etna, Stromboli, Kīlauea, Popocatépetl, Nyiragongo, Erebus …) – click for a fact.
- **Starry sky** in the dark design; the globe keeps turning slowly when idle.
- Layers menu: clouds and volcanoes can be turned off individually; “animations and effects” off = everything calm.

## [0.1.2] – 2026-10-29

### Fixed
- The 2D map is centred when switching and can no longer be dragged beyond its edge.

## [0.1.1] – 2026-10-29

### Changed
- The layers menu closes on a click outside.
- Highlighted countries: area only lightly tinted (relief/satellite shows through), much stronger outline.

## [0.1.0] – 2026-10-29

### Added
- 3D globe (Three.js, custom shader) with a smooth transition to the flat **Equal Earth map** (key `M`).
- Rotate, zoom, pinch, double-click zoom, momentum; jump to 11 regions with a camera flight.
- Base maps: **political**, **physical (relief)**, **satellite**, **night lights**, **knowledge globe**.
  Overlays: country borders (3 levels of detail), graticule with equator, tropics and polar circles, country names, capitals.
- Topic pack **countries & capitals**: 193 UN members + 5 marked special cases
  (Kosovo, Taiwan, Palestinian territories, Vatican City, Western Sahara), as of October 2026.
- Four question directions: country → capital, capital → country, show the country, recognise the country.
- Game modes: **flashcards**, **multiple choice** (smart distractors: neighbours, region, similar names), **typing**
  (typo tolerance per level, umlaut/ß substitutes, alternative names, explanations for typical mix-ups),
  **Where is …?** (points by distance), **hot & cold** (bonus).
- Filters by mode, direction, regions, difficulty, selection (review/new/random) and length.
- Learning curve: **Leitner** with 5 boxes; every answer is also logged as a grade (ready for FSRS).
- Gamification: XP, levels, streak with freeze, knowledge globe, confetti on level-up/perfect round, sounds.
- Four levels: „Entdecker“ (8+), „Fortgeschritten“, „Profi“, „Weltmeister“ (with an optional time limit); suggestion to move up or down.
- Several **player profiles**, stored in IndexedDB, **export/import as JSON**.
- Light/dark (button at the top or key `D`), colour-blind-safe palette, calm mode without effects, keyboard control,
  screen-reader announcements, touch control.
- A single `index.html` – starts with a double click, fully offline.
