# ORBIS – Bericht zu Version 0.1.0

Stand: 29.10.2026

## 1. Überblick

ORBIS 0.1.0 ist ein offline lauffähiges Geografie-Lernspiel für den Browser. Kern ist ein WebGL-Globus, der sich
per Knopfdruck in eine flache Equal-Earth-Karte verwandelt. Das erste Themenpaket „Länder & Hauptstädte“ ist
geprüft (Stand Oktober 2026). Gespielt wird in fünf Modi auf vier Stufen; Fortschritt, Profile und Sicherung
bleiben auf dem Gerät.

Lieferung: `dist/index.html` (eine Datei, ≈ 4,1 MB inkl. aller Karten und Daten) plus Quellcode.

## 2. Entscheidungen und Technik

| Thema | Entscheidung | Begründung |
|---|---|---|
| Renderer | eigener Three.js-Renderer (three 0.186) | Rasterebenen (Relief, Satellit, Nacht, später Bevölkerung/Klima) gehören auf die GPU; d3-Canvas wäre zu langsam, MapLibre kann flach nur Mercator. |
| Globus ↔ Karte | ein Gitter (360×180) in Länge/Breite, Vertex-Shader mischt Kugel- und Equal-Earth-Position | gleiche Ebenen in beiden Ansichten, weicher Übergang, keine zweite Darstellung nötig |
| Länderflächen | Canvas-Textur 4096×2048 (Flächen, gecacht per Zustandsschlüssel) + eigene Hervorhebungs-Textur | Färbung (politisch, Wissens-Globus) und Hervorhebungen ohne neue Geometrie |
| Linien | Grenzen/Küsten als LineSegments in 3 Detailstufen (je nach Zoom), Gradnetz eigene Ebene | bleiben beim Zoomen scharf |
| Treffer | Strahl → Kugel bzw. Ebene → Länge/Breite → `d3.geoContains` (LOD 1); Kleinstaaten zusätzlich als klickbare Punkte | Vatikan, Monaco & Co. sind sonst nicht treffbar |
| Geometrie-Logik | d3-geo (Entfernungen, Equal-Earth-Formel, Umkehrung) | dieselbe Formel läuft im Shader; Test prüft Hin- und Rückweg |
| Oberfläche | TypeScript ohne Framework, Vite 8, `vite-plugin-singlefile` | kleine Datei, Start per Doppelklick ohne Server |
| Speicher | IndexedDB (eine Verbindung), Fallback im Speicher mit Hinweis; Export/Import JSON mit Validierung | offline, mehrere Profile |
| Lernkurve | Leitner, 5 Kästen, Intervalle 1/2/5/12/30 Tage; falsche Karten nach 10 min wieder fällig, einmal am Rundenende wiederholt (ohne zweite Wertung) | für Kinder durchschaubar; Notenprotokoll pro Karte (max. 50) für späteren FSRS-Umstieg |
| Umstrittene Gebiete | Natural-Earth-Sicht „Deutschland“ (`_deu`), Sonderfälle mit Status und Erklärung, standardmäßig nicht abgefragt, Schalter „Sonderfälle einbeziehen“ (dann auf der Karte gestrichelt) | neutral, nichts stillschweigend weggelassen |

## 3. Datenpipeline

1. `scripts/build-geo.mjs` – Natural Earth 10m (deutsche Sicht) → mapshaper → TopoJSON in drei Stufen
   (2 %, 8 %, 30 % der Punkte; 142 KB / 412 KB / 1,3 MB), Felder nur `id` (ADM0_A3) und Kartenfarbe. Seen 50m.
2. `scripts/build-textures.py` – Rasterebenen 4096×2048 WebP:
   - **Physisch**: Landmaske aus Natural-Earth-Polygonen, Höhe aus dem Reliefbild, hypsometrische Farbskala,
     Schummerung aus Nordwest, Inlandeis (Antarktis, Grönland), Schelf/Tiefsee angenähert über Küstenabstand.
   - **Satellit**, **Nachtlichter**: NASA-Bilder, nur skaliert/konvertiert.
3. `scripts/seed-countries.mjs` – einmaliger Aufbau des Länderpakets aus Natural Earth + Kuratierungstabelle
   (Namen nach AA, Hauptstädte, Verwechslungs-Hinweise, Regionen, Schwierigkeit). Danach Pflege direkt im JSON.

Hinweis: Der Natural-Earth-Download-Server (naciscdn.org) war aus der Arbeitsumgebung nicht erreichbar; die
identischen Daten wurden aus dem offiziellen GitHub-Repo (Tag v5.1.2) bezogen.

## 4. Datenquellen und Lizenzen

| Quelle | Verwendung | Lizenz |
|---|---|---|
| Natural Earth 5.1.2 (github.com/nvkelso/natural-earth-vector) | Ländergrenzen (Sicht DE), Seen, Städte/Hauptstadt-Koordinaten, Bevölkerungsschätzung | gemeinfrei (public domain) |
| NASA Blue Marble (über three-globe-Repo) | Satellitenebene | gemeinfrei (NASA) |
| NASA Earth at Night / Black Marble (über three-globe-Repo) | Nachtlichter | gemeinfrei (NASA) |
| Reliefbild `earth-topology.png` (three-globe-Repo, NASA-Höhendaten) | Grundlage der physischen Karte | gemeinfrei (NASA); Repo MIT |
| Auswärtiges Amt, Verzeichnis der Staatennamen (Stand 28.07.2026) | deutsche Staatennamen und Hauptstadt-Schreibweisen | amtliches Werk, nur als Referenz genutzt |
| three.js 0.186 | Rendering | MIT |
| d3-geo 3.1, topojson-client 3.1 | Projektionen, Geometrie | ISC |
| mapshaper 0.7 (nur Build) | Vereinfachung | MPL-2.0 |

Für spätere Ebenen vorgemerkt: Köppen-Geiger (Beck et al. 2023, CC BY 4.0 → Namensnennung im Spiel),
timezone-boundary-builder (ODbL → Namensnennung + Share-Alike für die abgeleitete Datenbank),
NOAA ETOPO 2022 (gemeinfrei), GHSL/GPWv4 (CC BY 4.0), astronomy-engine (MIT).

## 5. Inhaltsprüfung

**Automatisch** (`tests/pack.test.ts`, 223 Tests insgesamt): genau 193 UN-Mitglieder, eindeutige Kennungen, jedes
Land hat Geometrie, Namen (de/en), Region, Schwierigkeit 1–5, gültige Koordinaten, Sonderfälle eine Erklärung;
Stichproben fester Fakten (Berlin, Astana, Gitega, Ciudad de la Paz, Jakarta, Kairo, Südafrika ×3, Sucre/La Paz, Kyjiw, Naoero).

**Recherche aktueller Änderungen** (Agent, Quellen u. a. AA-Staatennamen 07/2026, Wikipedia „List of national capitals“, AP):

| Thema | Ergebnis im Spiel |
|---|---|
| Äquatorialguinea | Hauptstadt **Ciudad de la Paz** (Dekret 02.01.2026); Malabo als „bis Januar 2026“ erklärt |
| Nauru | heißt seit 2026 **Naoero** (AA-Liste); „Nauru“ wird akzeptiert; keine offizielle Hauptstadt, Yaren als Regierungssitz |
| Ukraine | **Kyjiw** (AA seit 02/2024); Kiew, Kyiv akzeptiert |
| Indonesien | weiter **Jakarta** (Erlass zu Nusantara fehlt, Verfassungsgericht 05/2026); Hinweis im Info-Text |
| Ägypten | weiter **Kairo**; „Neue Hauptstadt“ als Regierungssitz im Info-Text (Gesetz noch nicht in Kraft – unsicher) |
| Burundi, Kasachstan, Palau | Gitega, Astana, Ngerulmud |
| Mehrfach-Hauptstädte | Bolivien (Sucre/La Paz), Südafrika (Pretoria/Kapstadt/Bloemfontein), Eswatini (Mbabane/Lobamba) – alle akzeptiert |
| Offiziell vs. Regierungssitz | Côte d’Ivoire, Benin, Sri Lanka, Tansania, Malaysia, Niederlande, Schweiz: offizielle Hauptstadt richtig, die andere Stadt gibt eine erklärende Rückmeldung |
| Schreibweisen (AA) | Aschgabat, Eriwan, Ulan Bator, Tiflis, Chisinau – gängige Varianten werden akzeptiert |
| UN | weiterhin 193 Mitglieder; Palästina und Heiliger Stuhl Beobachter |

**Stichprobe** (45 zufällige Länder, zweiter Agent): Hauptstädte, Schreibweisen und Koordinaten (alle < 10 km) ohne Befund.

Offen/unsicher: Inkrafttreten des ägyptischen Hauptstadtgesetzes; mögliches Referendum zu Naoero; ein eventueller
Erlass zu Nusantara nach Mai 2026. Vor jeder neuen Version erneut prüfen.

## 6. Tests

- **Unit-Tests (Vitest)**: Antwortprüfung (Normalisierung, Toleranz je Stufe, Alternativnamen, Hinweise), Leitner,
  XP/Level, Stufenvorschlag, Serie mit Frostschutz, Export/Import, Rundenablauf, Entfernungspunkte, Datenpaket,
  Projektionen. **223/223 grün.**
- **Browser-Rauchtest (Playwright, Chromium mit Software-Rendering)**: Onboarding, Info-Karte per Klick, Ebenen,
  2D-Karte, Runde „Auswahl“ komplett, „Wo liegt …?“, „Heiß & Kalt“, Wissens-Globus, Hell/Dunkel – Desktop
  (1366×800, hell) und Handy (390×844, dunkel), ohne Konsolenfehler. Screenshots im Ordner `shots/`.
- Bildrate im Test: ≈ 17 Bilder/s **mit reinem Software-Rendering ohne Grafikkarte**; auf echter Hardware
  deutlich mehr (Ziel 60 fps) – bitte auf deinem Laptop/Tablet gegenprüfen.

## 7. Reviews und Korrekturen

Drei Review-Agenten (Fehler/Leistung, Barrierefreiheit/Kinder-UX, Inhalts-Stichprobe) und eine zweite Durchsicht
des Korrektur-Diffs. Umgesetzt u. a.:

1. Getippte Namen **anderer** Länder/Hauptstädte zählten als „fast richtig“ (z. B. Irak statt Iran) → jetzt falsch mit Erklärung „X gehört zu Y“.
2. Tasten wirkten hinter offenen Dialogen; gehaltene Enter-Taste beantwortete die nächste Frage → abgefangen.
3. Wiederholung am Rundenende hob die Karte erneut an → zählt nicht mehr für die Lernkurve.
4. Flächen-Textur wurde bei jeder Hervorhebung komplett neu gezeichnet (~100 ms) → Flächen gecacht, Hervorhebungen eigene Ebene; Beschriftungen nur noch bei Änderung ins DOM geschrieben.
5. Fällig-Knopf zählte Karten, die im gewählten Modus nicht spielbar sind → korrigiert.
6. Flüge über die Datumsgrenze in der 2D-Karte sprangen → lineare Bewegung.
7. Touch: Fingerzittern verhinderte Klicks, Zwei-Finger-Gesten lösten Klicks aus → Toleranz und Gestenerkennung.
8. Import: unvollständige Daten konnten das Spiel stören, Farbe ungeprüft → vollständige Validierung/Ergänzung.
9. IndexedDB: Abbruch blieb hängen, Speicherfehler unsichtbar → eine Verbindung, Fehlerbehandlung, Hinweis.
10. Barrierefreiheit: Tastaturbedienung für die Kartenmodi (Fadenkreuz + Enter), Fokusführung, Screenreader-Ansagen,
    ✓/✗ statt nur Farbe, Blau/Orange bei farbenblind-sicherer Palette, Kontraste angehoben, größere Touch-Ziele,
    Zeitlimit abschaltbar, einfachere Texte für Kinder, Handy-Kopfzeile passt auf 390 px.
11. Dunkle Säume an Hervorhebungen → vormultiplizierte Alpha-Mischung.

## 8. Bekannte Grenzen

- Die physische Karte basiert auf einem 2048-px-Höhenbild: in starker Vergrößerung weich. Echte Topografie mit
  Meerestiefen (ETOPO 2022) folgt als eigene Ebene.
- Die flache Karte ist fest auf 0° Länge zentriert (Pazifik am Rand).
- Beschriftungen: einfache Kollisionsvermeidung, keine Beschriftung entlang großer Flächen.
- Ohne WebGL läuft der Globus nicht (Hinweis wird angezeigt).
- Speicherung pro Browser – für ein zweites Gerät Export/Import nutzen.
- „Wusstest du?“-Fakten pro Land sind noch knapp (Hauptstadt, Einwohner, Region, Nachbarn, Hinweise).

## 9. Nächste Schritte (Vorschlag v0.2)

Einstufungstest, Ozeane & Meere, Flüsse (Linien-Abfrage), weitere Rasterebenen (Topografie, Bevölkerung, Landnutzung),
Tag/Nacht-Grenze live, „Wusstest du?“-Texte. Details: `ROADMAP.md`.

## 10. Version 0.2.0 – Erweiterungen

**Neu:** Tageschallenge, Einstufungstest, „Wusstest du?“-Fakten, Flaggen, Detektiv, Flugreise, Duell, Abzeichen,
Wahre Größe, Tag & Nacht mit Sonnen-Simulator, Wahrzeichen und Tiere, Vorlesen. Details: `CHANGELOG.md`.

**Technik in Kürze**
- Tageschallenge: Zufall mit Startwert aus dem Datum (`game/extras.ts`), Versuch wird schon beim Start vermerkt.
- Einstufung: Treppenverfahren (Start Stufe 2, richtig +1, falsch −1), Ergebnis aus den letzten 8 Antworten; nur Länder unterhalb der ermittelten Stufe werden in Kasten 2 vorgemerkt.
- Flugreise: Großkreis mit d3-geo, überflogene Länder in ~10-km-Schritten bestimmt; Ablenker liegen nicht an der Route.
- Wahre Größe: Drehung auf der Kugel (Rodrigues), Fläche bleibt exakt erhalten (Test).
- Tag & Nacht: Subsolarpunkt nach NOAA-Formeln (Test gegen Sonnenwenden/Tagundnachtgleiche), im Shader mit Dämmerungssaum und Nachtlichter-Textur.
- Flaggen als eigenständige Bilder (Data-URL), damit SVG-IDs verschiedener Flaggen nicht kollidieren.

**Quellen und Lizenzen (zusätzlich)**
| Quelle | Verwendung | Lizenz |
|---|---|---|
| flag-icons 7.6 (github.com/lipis/flag-icons) | Flaggen, mit SVGO verkleinert | MIT |
| eigene Texte | 396 „Wusstest du?“-Fakten, 32 Wahrzeichen/Tiere, 20 Vulkane | – |

**Inhaltsprüfung:** Ein Agent hat alle 396 Fakten und 32 Marker gegengeprüft (Websuche bei Unsicherheit). 7 Fakten wurden
korrigiert (u. a. Kakao stammt aus Südamerika, nicht Mexiko; Waitomo-„Glühwürmchen“ sind Mückenlarven; Koboldmakis sind keine Affen;
Vogelarten-Rekord Kolumbiens als veränderliche Rangliste entschärft). Keine Koordinatenfehler.

**Review:** Ein Review-Agent fand 12 Punkte, alle behoben, u. a.: Flaggen-ID-Kollision, Tageschallenge per Neuladen wiederholbar,
Flugzeug flog nach Abbruch weiter, widersprüchlicher Detektiv-Hinweis („östlich von Afrika“ bei afrikanischen Ländern), Fakten-Hinweise
mit abgewandeltem Ländernamen, doppelte Karten im Duell, Sonnen-Regler sprang einen Tag weiter, Küsten-Hinweis am Kaspischen Meer.
Zusätzlich gefunden und behoben: Markierungen blieben auf beschleunigten Canvas manchmal sichtbar.

**Tests:** 238 Unit-Tests grün; Browser-Rauchtest und neuer Funktionstest (`tests/features.mjs`: Einstufung, Tageschallenge,
Detektiv, Flugreise, Flaggen, Duell, Abzeichen, Wahre Größe, Tag & Nacht, Wahrzeichen) ohne Fehler.

**Grenzen:** Die Datei ist durch die Flaggen auf ≈ 6,5 MB gewachsen. Vorlesen hängt von den auf dem Gerät installierten deutschen
Stimmen ab. Die Tageschallenge gilt pro Gerät (keine Synchronisation).

## 11. Version 0.3.0 – Einladender, mit Begleitern, zum Ausprobieren

**Auftrag:** edler und einladender; Hilfen zum Dranbleiben; nicht frontal, sondern für Menschen, die über Bilder und Ausprobieren lernen.

### 11.1 Studienlage und was daraus folgt
Angaben aus den geöffneten Seiten. Bei (*) stammt der Wert aus einer Zusammenfassung der Seite, nicht aus wörtlich gelesenem Text.

| Befund | Quelle | Umsetzung |
|---|---|---|
| Entdecken ganz ohne Hilfe ist schlechter als Erklären (d = −0,38); Entdecken mit Hilfe ist besser als andere Unterrichtsformen (d = 0,30). Achtung: Erwachsene profitierten mehr als Kinder (*). | Alfieri u. a. 2011, https://www.fisme.science.uu.nl/publicaties/literatuur/2011_alfieri_discovery_learning.pdf | Jedes Spiel gibt bei Fehlversuchen gezielte Hilfe (Himmelsrichtung, Platz zeigen, Tipp); für Kinder früher als für Erwachsene |
| Pädagogische Figuren: kleiner, signifikanter Lerneffekt, bei Schulkindern größer als bei Studierenden | Schroeder u. a. 2013, https://rex.libraries.wsu.edu/esploro/outputs/journalArticle/How-Effective-are-Pedagogical-Agents-for/99900601056901842 | Begleiter in allen Spielen |
| Figuren steigern Zutrauen (g = 0,29) und Interesse (g = 0,30 *), **nicht** Beteiligung (*) oder innere Motivation (*). Mimik (*) und nicht-menschliche Figuren (*) schnitten besser ab. | Gladstone u. a. 2025, https://link.springer.com/article/10.1007/s10648-025-10050-2 | Tiere mit sechs Gesichtsausdrücken; Dranbleiben hängt bewusst nicht allein an der Figur |
| Kinder strengen sich für eine Figur, der sie etwas beibringen, mehr an als für sich selbst; am stärksten bei Schwächeren | Chase u. a. 2009, https://purl.stanford.edu/zm369yx3532 | „Stimmt das?“: Der Begleiter irrt sich, das Kind verbessert |
| Spielelemente wirken auf Lernen (g = 0,49) und Motivation (g = 0,36); in den strengsten Studien war der Motivationseffekt nicht mehr signifikant (*). Spielgeschichte und Wettbewerb kombiniert mit Zusammenarbeit fielen günstig auf. | Sailer & Homner 2020, https://link.springer.com/article/10.1007/s10648-019-09498-w | Weltreise als Rahmen; Punkte treten in den Hintergrund |
| Neugier verbessert das Behalten (70,6 % gegen 54,1 %; nach einem Tag 45,9 % gegen 28,1 %) – gemessen an Erwachsenen; Überblick für Kinder ab 10: ähnlich | Gruber u. a. 2014, https://pmc.ncbi.nlm.nih.gov/articles/PMC4252494 · Gruber & Fandakova 2021, https://pmc.ncbi.nlm.nih.gov/articles/PMC8363506 | Weltlabor: erst vermuten, dann auflösen |
| Selbst abrufen schlägt nochmal ansehen, auch räumlich (kleine Studie, 60 Studierende) | Carpenter & Kelly 2012, https://scispace.com/pdf/tests-enhance-retention-and-transfer-of-spatial-learning-1qvax1jeut.pdf | Puzzle und Finale je Etappe; Leitner-Wiederholung bleibt |
| Eine gerissene Serie demotiviert (66 % gegen 58 % machten weiter; kurzer Laborversuch, Erwachsene) | Silverman & Barasch 2023, beschrieben in https://www.psychologytoday.com/us/blog/ulterior-motives/202306/how-broken-streaks-sap-motivation | Reisetage statt Serie, eigenes Wochenziel, freundliche Rückkehr |
| „Lerntypen“: Unterricht passend zum angeblichen Typ bringt praktisch nichts (d = 0,04) | Hattie & O'Leary 2025, https://link.springer.com/article/10.1007/s10648-025-10002-w | Kein Lerntypen-Test. Bilder und Ausprobieren gibt es für alle, und jeder wählt frei |

Nicht verwendet, weil die Seiten nicht luden: Meta-Analyse zu Gamification und Selbstbestimmung (Springer s11423-023-10337-7), Deci/Koestner/Ryan 1999 zu Belohnungen.
Die Umsetzungen sind aus den Befunden abgeleitet; ob ORBIS selbst so wirkt, hat niemand gemessen.

### 11.2 Technik
- `game/journey.ts` (Etappen, Pass, Woche), `game/handson.ts` (Spiellogik), `game/grammar.ts` (Artikel/Fälle) – alles ohne Oberfläche testbar.
- `ui/activity.ts` Grundlage der Mitmach-Spiele, `ui/handson.ts`, `ui/lab.ts`, `ui/mascot.ts` (Figuren als SVG), `ui/art.ts` (Kachelbilder).
- `globe/vector.ts`: Canvas-2D-Ebene über dem Globus für Umrisse, Routen und Puzzleteile. Die Bühne geht über die ganze Breite, `setPad` rückt die Bildmitte neben das Bedienfeld.
- Neue Profilfelder: `journey`, `passport`, `days`, `weekGoal`, `companion`, `outfit`, `settings.buddy`. `migrate` leitet Reisetage und Stempel aus altem Verlauf und Lernstand ab.

### 11.3 Inhaltsprüfung
- Nachbarn, Küste und Flächen aller 193 UN-Staaten gegen den Datensatz `world-countries` abgeglichen; Abweichungen siehe CHANGELOG. Für 48 Länder gelten nun feste Flächenwerte.
- Grenzen in Übersee oder mit Streit (Hans-Insel, Ceuta/Melilla, Golan, Gibraltar, Zypern, St. Martin, Französisch-Guayana) werden nie als „falsch“ abgefragt.

### 11.4 Review und Tests
- Review-Agent: 20 Punkte, alle behoben (u. a. Hänger im Tunnel, zu strenges Puzzle bei Inselstaaten, Vorlesen übersprang die Behauptung, Ergebnis ging beim frühen Aussteigen verloren, drei Spiele ohne Tastatur). Einen zweiten Review-Durchgang über diese Korrekturen gab es nicht, dafür die vollständigen Tests.
- 251 Unit-Tests; Browser: `smoke.mjs`, `features.mjs`, neu `mitmach.mjs` (Ziehen mit Maus und Finger, Tastatur, ganze Etappe, Weltlabor, Übernahme eines 0.2.0-Profils, Handy).

### 11.5 Grenzen
- Bildrate nur in Software-Darstellung gemessen (3–7 Bilder/s, nicht aussagekräftig). Durch Relief und größere Bühne hat der Grafikchip mehr zu tun als in 0.2.0 – auf einem Tablet prüfen.
- Kinder haben 0.3.0 noch nicht ausprobiert.

### 11.6 Schriften
Figtree und Young Serif, SIL Open Font License 1.1, über Fontsource eingebettet.

## 12. Git und Release-Bau (2026-12-27)
- **Repo:** `otbstar/orbis` (privat), Erstimport 0.3.0 als Commit `36d43a9`, Tag `v0.3.0`. Gepflegt über vmctl/git-sync.
- **Release:** `.github/workflows/release.yml` startet bei jedem Tag `vX.Y.Z`: Version gegen `package.json` prüfen, `npm ci`, Typprüfung, Unit-Tests (bis zu drei Versuche), `npm run build`, `tools/package.sh`, Release anlegen. Ein Tag `release/vX.Y.Z` holt das Paket für ältere Versionen nach und löscht sich nach Erfolg selbst.
- **Übernommen von temperwall** (dort nach mehreren Fehlläufen gefunden): fremde Actions auf festen Commit, nur das Token des Laufs mit `contents: write`, Werkzeug fest vorgegeben (Node 22 auf `ubuntu-24.04`), Fehler als Klartext auf der Übersichtsseite, vorher kompletter Probelauf mit frischem Stand.
- **Paket:** `ORBIS.html`, `LIESMICH.txt`, `CHANGELOG.md`, `QUELLEN.md` (Abschnitt 4 plus Schriften und Flaggen); Abbruch, wenn die HTML fehlt, zu klein ist oder Dateien nachlädt. Prüfsumme liegt bei.
- **Probelauf:** Build aus frischem Stand ist byte-gleich mit der `ORBIS.html` auf dem PC (reproduzierbar). Browser-Tests (`npm run smoke`) laufen auf GitHub nicht.

## 13. Version 0.3.1 – Startseite ohne Profil (2026-12-27)
- **Fehler:** Vor dem ersten Profil griffen Logo (`renderHome`), Ebenen (Tag-Nacht-Einstellung), Hell/Dunkel und Zahnrad auf das noch fehlende Profil zu und brachen still ab; der Profil-Chip war eine leere Pille und öffnete eine leere Profilliste, deren „Zurück“ wieder abbrach.
- **Lösung:** Ohne Profil zeichnet `refreshOverlay()` mit Standardwerten (Palette „standard“, kein Wissensstand) und ersetzt `firstLook()`; Basiskarten wirken damit schon auf der Startseite. Design ohne Profil in `themePref`, beim Anlegen ins Profil übernommen. Ebenen ohne Wissens-Globus und Tag-Nacht. Zahnrad → `renderStartSettings()` (Design, Wiederherstellen, Über ORBIS). Chip bis zum ersten Profil ausgeblendet. Tasten M und D auch ohne Profil.
- **Tests:** neu `tests/start.mjs` (jeder Knopf der Kopfzeile ohne Profil, keine Seitenfehler, Design-Übernahme); vor der Korrektur 7 Fehlschläge und 3 Seitenfehler, danach alles grün. `smoke`, `features`, `mitmach`, 251 Unit-Tests und Typprüfung grün.
- Nebenbei: `package-lock.json` trug unter `packages[""]` noch Version 0.2.0.

## 14. Version 0.3.2 – Ebenen verraten keine Lösungen (2026-12-27)
- **Bestand:** Quizrunden (`Play`), Puzzle und Länderreise setzen `suppressLabels` (Ländernamen und Hauptstädte aus, Kleinstaaten-Tooltip „Kleiner Staat“). „Stimmt das?“ und Schatzsuche lassen die Ebenen bewusst an („Auf dem Globus nachschauen ist erlaubt“) – auch bei Fragen, deren Lösung eine Ebene direkt zeigt.
- **Lösung:** `App.quizHide(names, capitals)` blendet je Frage aus, was die Lösung verrät, und liefert einen Hinweis, wenn dadurch eine eingeschaltete Ebene verschwindet. Neues Flag `suppressCapitals` (nur Hauptstädte). Zurückgesetzt in `shell()`, `endActivity()` und `resetStage()`; `userLayers` bleibt unangetastet.
  - „Stimmt das?“: Behauptung `hauptstadt` → Hauptstädte aus (Ländernamen bleiben, man muss das Land ja finden).
  - Schatzsuche: Auftrag `name` → Ländernamen und Hauptstädte aus; Auftrag `hauptstadt` → Hauptstädte aus.
- **Nicht nötig:** Basiskarten (Satellit, Nacht, physisch, Wissens-Globus) enthalten keine Namen; Wahrzeichen und Vulkane sind in allen Übungen ohnehin ausgeblendet.
- **Tests:** neu `tests/verdeckt.mjs` (Ebenenzustand je Fragetyp, Hinweis, Kleinstaaten-Tooltip, Wiederherstellung); vorher 7 Fehlschläge, danach grün. `smoke`, `features`, `mitmach`, `start`, 251 Unit-Tests, Typprüfung grün.

## 15. Version 0.3.3 – Kartenmodus für die Schatzsuche, englische GitHub-Texte (2026-12-27)
- **Kartenmodus:** Neue Einstellung `mapForSearch` („Suchaufgaben auf der flachen Karte“, Vorgabe an, `migrate()` ergänzt sie bei alten Profilen). Die Schatzsuche wechselt beim Start auf die flache Karte (Hinweis bei der ersten Aufgabe) und beim Beenden zurück – aber nur, wenn sie selbst gewechselt hat und der Spieler nicht schon selbst zurückgewechselt ist (Muster wie `FlightLab`). Weitere Übungen: siehe ROADMAP („Idee: Kartenmodus je Übung“).
- **GitHub-Texte auf Englisch** (Vorgabe des Admins): README, CHANGELOG (daraus die Release-Texte, `tools/package.sh` 1.1), Commit-Nachrichten. Deutsch bleiben das Spiel, `LIESMICH.txt` im Paket und die internen Dokumente (BERICHT, ROADMAP, UEBERGABE). `release.yml` 1.1 nimmt beim Nachholen (`release/vX.Y.Z`) den Text aus dem aktuellen Changelog, damit ältere Releases englische Texte bekommen.
- **Tests:** neu `tests/karte.mjs` (wechselt und kehrt zurück, bleibt flach wenn schon flach, kein Zurückspringen nach eigenem Wechsel, Einstellung aus); `migrate`-Test um die Einstellung ergänzt. Alle Browser-Tests, Unit-Tests und Typprüfung grün.
- Nebenbei: In `package-lock.json` hat auch eine Abhängigkeit die Version 0.3.2 – beim Hochzählen nur die beiden ORBIS-Einträge ändern.

## 16. Version 0.4.0 – Hintergrund-Geklimper mit Streichern (2026-12-27)
- **Wunsch:** sanftes Hintergrundgeklimper, auch schon auf der Startseite. Freie Musikstücke (FMA) kommen später als Zwischenversion; zuerst ein im Browser erzeugtes Geklimper (keine Dateien, keine Lizenzfragen, kleine Datei).
- **Aufbau:** `src/game/klimper.ts` (Notengenerator ohne Audio, testbar) und `src/ui/ambient.ts` (Web-Audio-Stimmen). Akkordfolge C – a – F – G, je Akkord zwei Takte zu 4 s (Tempo 60). Glöckchen/Kalimba (Sinus + Oktave + kurzer unharmonischer Anschlag), Streicher (zwei um ±7 Cent verstimmte Sägezähne, Tiefpass 1150 Hz, Vibrato 5 Cent, 2,2 s Einblenden), Bass (weicher Sinus). Echo 0,36 s mit gedämpfter Rückkopplung.
- **Abstimmung mit dem Admin (Hörproben):** erste Fassung zu leise (−48 dBFS) → angehoben; Streicher dazu („klingt gut“); Geklimper war „etwas unrhythmisch“ → Achtelraster mit Rhythmusmustern je Takt, betonte Schläge nur Akkordtöne der Streicher, dazwischen Durchgangstöne aus C-Dur → „passt, nehmen wir“.
- **Pegel** (50 %): Spitzen ≈ 0,065 (etwa so hoch wie die Effekt-Töne), RMS ≈ −39 dBFS; bei 100 % ≈ −33 dBFS. Während Fragen 0,7-fach und weniger Töne (≈ −45 dBFS).
- **Bedienung:** Start erst nach der ersten Bedienung (Autoplay-Regel der Browser); Lautsprecher-Knopf in der Kopfzeile; Schalter und Regler in den Einstellungen (auch ohne Profil, wird beim Anlegen übernommen); Einstellungen `ambient`/`ambientVol` (migrate: an, 50 %, unsinnige Werte → 50 %). Pause bei verborgenem Tab; nach der Pause wird nichts nachgeholt. Gemeinsamer AudioContext mit den Effekten (`audioCtx()` in `sound.ts`).
- **Tests:** `tests/klimper.test.ts` (Raster, Harmonie, Streicher, Dichte, Reproduzierbarkeit), `tests/klang.mjs` (Browser: Start nach Klick, Knopf, Einstellungen, Stimmung, Pegel per OfflineAudioContext). 258 Unit-Tests, alle sieben Browser-Tests grün.
- **Hinweis Nachholen alter Releases:** Der erweiterte `migrate`-Test lässt `release/v0.3.x` scheitern (siehe §15).

## 17. Screenshots für die GitHub-Seite (2026-12-27)
- **Warum auf GitHub erzeugt:** Der Git-Weg über vmctl (`file_write`) überträgt nur Text; Bilder als Base64 wären über eine Million Zeichen. Deshalb baut `.github/workflows/screenshots.yml` das Spiel, lässt `smoke`, `features` und `mitmach` laufen (die Screenshots entstehen dabei ohnehin) und committet die Auswahl nach `docs/img`.
- **Auslöser:** Tag `shots/<name>` (z. B. `shots/v0.4.0`), löscht sich nach Erfolg selbst. Playwright fest auf 1.63.0 (wie lokal), Chromium mit SwiftShader.
- **Auswahl:** `tools/screenshots.mjs` (1.0): neun Bilder (Startseite, Puzzle, Quiz-Rückmeldung, Flug, Wahre Größe, Länderwaage, Schatzsuche, Nachtlichter, Reisepass) auf 1280 px, JPEG 80 %, plus zwei Handy-Ansichten nebeneinander; zusammen etwa 1 MB. Bricht ab, wenn ein Bild fehlt.
- **README:** Titelbild, Tabelle mit englischen Bildunterschriften, Handy-Bild; Abschnitt „Publishing a new version“ um das Auffrischen ergänzt.
- Die Workflow-Commits laufen unter `github-actions[bot]`; vor dem nächsten Commit über git-sync immer `git pull --rebase`.
