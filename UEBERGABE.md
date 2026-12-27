# ORBIS – Übergabe nach v0.3.0

Für den nächsten Chat im Projekt **PrioC**. Bitte zuerst `BERICHT.md` und `ROADMAP.md` lesen.

## Stand
- Version **0.3.0** fertig, Tests grün (251 Unit-Tests, Browser: `smoke`, `features`, `mitmach`).
- Ordner auf dem Rechner des Admins: `<arbeitsordner>\orbis` (Quellcode + `dist/index.html`).
- **0.3.0 liegt noch nicht auf dem Rechner des Admins** (Sitzung war mit keinem Computer verbunden): er lädt `ORBIS.html` bzw. das ZIP aus dem Chat. Im Ordner liegt bis dahin 0.2.0.
- Spielen: `ORBIS.html` im Hauptordner doppelklicken (= `dist/index.html`). Die `index.html` im Hauptordner ist nur die Build-Vorlage.

## Wichtig zu wissen
- **`data/packs/laender-hauptstaedte.json` ist die Quelle der Wahrheit** – nicht neu seeden.
- Rohdaten für die Pipeline in `../dl` (Natural Earth 5.1.2 GeoJSON vom GitHub-Repo, Texturen aus dem three-globe-Repo); naciscdn.org war aus der Cloud-Umgebung blockiert.
- Renderer: `src/globe/renderer.ts` – Shader-Funktion `proj()` mischt Kugel und Equal Earth; Kamera in `placeCamera()`; DOM-Beschriftungen in `updateDom()`.
- Flächen: `Overlay` (gecacht per Schlüssel) und `HighlightLayer` (Hervorhebungen) in `src/globe/overlay.ts`; Texturen vormultipliziert.
- Neue Themenpakete: Typ in `src/game/types.ts` erweitern; Karten-Erzeugung in `src/game/cards.ts`.
- Lernstand pro Karte inkl. Notenprotokoll (`log`) → FSRS (`ts-fsrs`) kann später daraus rechnen.
- 0.2: Spiel-Extras in `src/game/extras.ts` (Tageschallenge, Einstufung, Detektiv-Hinweise, Abzeichen), Runden-Varianten in `src/ui/play.ts` (`cfg.special`: daily/placement/duel; Modi detektiv/flug), Sonnenstand `src/globe/sun.ts`, Effekte `src/globe/effects.ts`.
- Fakten (`trivia`) und ISO-2 im Länderpaket; Flaggen `src/data/flags.json` (aus flag-icons, `scripts/build-flags.mjs`); Wahrzeichen `src/data/landmarks.json`.
- Canvas für Flächen/Hervorhebungen mit `willReadFrequently` (CPU) – sonst blieben gelöschte Markierungen auf manchen GPUs stehen.

- 0.3: Weltreise `src/game/journey.ts`, Mitmach-Spiele `src/ui/handson.ts` + `src/ui/lab.ts` (Basis `activity.ts`), Figuren `src/ui/mascot.ts`, Vektor-Ebene `src/globe/vector.ts`, Ländernamen im Satz immer über `src/game/grammar.ts`. Studien und Begründungen: BERICHT Abschnitt 11.
- Browser-Tests brauchen `ln -sfn $(npm root -g)/playwright node_modules/playwright`.

## Offene Prüfpunkte
- Hauptstadt Ägypten (Gesetz zur „Neuen Hauptstadt“), Naoero-Referendum, Nusantara-Erlass.
- Bildrate auf der Hardware des Admins (Ziel 60 fps) und auf einem Tablet.
- Rückmeldung der Kinder: Stufe Entdecker zu leicht/schwer? Texte verständlich?

## Nächster Schritt
Rückmeldung der Kinder zu 0.3.0 (Puzzle, Länderreise, Begleiter, Texte), Bildrate auf dem Tablet. Danach v0.4/v0.5 laut Roadmap; Themenpakete (Meere, Flüsse, Gebirge, Bundesländer) stehen noch aus.
