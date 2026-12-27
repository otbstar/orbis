# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionierung nach SemVer.

## [0.3.2] – 2026-12-27

### Behoben
- **Übungen verraten die Lösung nicht mehr über eingeschaltete Ebenen:** Bei „Stimmt das?“ werden für Behauptungen über Hauptstädte die Hauptstädte ausgeblendet. Bei der Schatzsuche verschwinden für „Land beginnt mit …“ die Ländernamen (auch im Tooltip der Kleinstaaten) und für „Hauptstadt beginnt mit …“ die Hauptstädte. Ein kurzer Hinweis sagt, was ausgeblendet ist; danach gelten wieder die eigenen Ebenen. Quizrunden, Puzzle und Länderreise blendeten Namen und Hauptstädte schon vorher aus.

### Neu
- Browser-Test `tests/verdeckt.mjs` (Teil von `npm run smoke`).

## [0.3.1] – 2026-12-27

### Behoben
- **Startseite vor dem ersten Profil:** Die Knöpfe oben taten teils nichts oder führten ins Leere. Jetzt führt das ORBIS-Logo zur Begrüßung, das Ebenen-Menü öffnet (ohne Wissens-Globus und Tag-Nacht, die ein Profil brauchen), Hell/Dunkel zeigt sein Symbol und schaltet um (auch Taste D), und das Zahnrad zeigt Design, „Wiederherstellen“ und „Über ORBIS“. Der leere Profil-Knopf erscheint erst mit einem Profil. Das gewählte Design wird ins neue Profil übernommen.

### Neu
- Browser-Test `tests/start.mjs` für die Startseite ohne Profil (Teil von `npm run smoke`).
- **Fertiges Paket auf GitHub:** Jeder Versions-Tag baut ORBIS, prüft es (Typprüfung, Unit-Tests) und legt `orbis-X.Y.Z.zip` mit Prüfsumme auf die Release-Seite (`.github/workflows/release.yml`, `tools/package.sh`).

## [0.3.0] – 2026-12-22

### Neu
- **Weltreise**: 16 Etappen mit je 4 Stationen (Umschauen, Puzzle, Länderreise oder „Stimmt das?“, Finale). Ein klarer nächster Schritt, nichts gesperrt; die Etappen sind Stecknadeln auf dem Globus.
- **Drei Begleiter** (eigene Zeichnungen, echte Weltenwanderer): Pip (Küstenseeschwalbe), Nuri (Meeresschildkröte), Fips (Polarfuchs) – mit Mimik, Reisekleidung und Texten ohne Vorwürfe; abschaltbar.
- **Mitmach-Spiele**: Länder-Puzzle zum Ziehen, Länderreise von Nachbar zu Nachbar, „Stimmt das?“ (der Begleiter irrt sich, das Kind verbessert), Schatzsuche mit vielen richtigen Lösungen, Weltlabor (Sonne stellen, Länderwaage, Loch durch die Erde, kürzester Weg).
- **Reisepass** mit Stempel je Land, **Reisetage** und selbst gewähltes **Wochenziel**; 7 neue Abzeichen (35).
- **Gestaltung**: Morgenhimmel/Sternennacht, Atlasfarben mit Relief, schwebendes Bedienfeld, neue Schriften, gestochen scharfe Umrisse (Vektor-Ebene).
- Globus per Tastatur bedienbar (Fadenkreuz + Enter) in allen Mitmach-Spielen.

### Geändert
- Startseite neu; die bisherigen Quizformen stehen unter „Eigene Runde“.
- Statt der Tages-Serie, die reißen kann, zählen Reisetage, die nie verloren gehen. Alte Spielstände werden übernommen.
- Rückmeldungen bei Fehlern erklären, statt nur „Leider nicht“ zu sagen.

### Behoben
- Artikel und Fälle bei Ländernamen („Hauptstadt von der Ukraine“ statt „von Ukraine“, „Wo liegen die Niederlande?“).
- Südsudan galt als Küstenland; Grenzen Syrien–Israel, Sambia–Botsuana und Italien–Vatikanstadt fehlten; Flächen kleiner Inselstaaten waren viel zu klein.
- Länderbestimmung auf Flugrouten deutlich schneller (Vorprüfung über umschließende Rechtecke).

## [0.2.0] – 2026-10-30

### Neu
- **Tageschallenge**: jeden Tag dieselben 10 Fragen für alle Profile, ein Versuch pro Tag, Familien-Rangliste.
- **Einstufungstest** (15 adaptive Fragen): schlägt eine Stufe vor und merkt sicher Gewusstes in Kasten 2 vor; auch direkt beim Anlegen eines Profils.
- **„Wusstest du?“**: zwei kindgerechte, geprüfte Fakten pro Land – nach jeder Antwort und in der Länder-Info.
- **Flaggen** für alle 198 Länder: neue Abfragen „Flagge → Land“ und „Land → Flagge“ (Karteikarten, Auswahl, Eintippen).
- **Detektiv / Wer bin ich?**: Hinweise nacheinander, je früher erraten, desto mehr Punkte.
- **Flugreise**: Flugzeug fliegt auf der Großkreis-Route – über welches Land geht die Reise?
- **Duell** zu zweit an einem Gerät, jeder mit Fragen passend zur eigenen Stufe.
- **Abzeichen** (28) mit Sammelalbum und Statistik.
- **Wahre Größe**: Länder flächentreu über den Globus schieben (Grönland am Äquator!).
- **Tag & Nacht live** mit Stadtlichtern auf der Nachtseite, Sonnenpunkt und Sonnen-Simulator (Uhrzeit, 20. März / 21. Juni / 23. September / 21. Dezember).
- **Wahrzeichen und Tiere**: 32 anklickbare Punkte mit Fakten (Eiffelturm, Pyramiden, Kaiserpinguine, Pandas …).
- **Vorlesen** der Fragen und Hinweise mit der Stimme des Geräts (für Entdecker standardmäßig an).

### Behoben
- Markierungen auf dem Globus blieben manchmal stehen, obwohl sie gelöscht waren (Canvas-Zeichenfläche jetzt CPU-basiert).

## [0.1.3] – 2026-10-29

### Neu
- **Ziehende Wolken**: eigene Wolkenschicht über dem Globus, die nach den echten Windgürteln zieht (Passat nach Westen, Westwinde nach Osten); blendet beim Heranzoomen und während Fragen ab.
- **Wellen**: wandernde Lichtreflexe auf Meeren und großen Seen.
- **Glimmende Vulkane**: 20 bekannte aktive Vulkane (Ätna, Stromboli, Kīlauea, Popocatépetl, Nyiragongo, Erebus …) – anklicken zeigt einen Fakt.
- **Sternenhimmel** im dunklen Design, Globus dreht sich im Leerlauf langsam weiter.
- Ebenen-Menü: Wolken und Vulkane einzeln abschaltbar; „Animationen und Effekte“ aus = alles ruhig.

## [0.1.2] – 2026-10-29

### Behoben
- 2D-Karte wird beim Umschalten mittig eingepasst und lässt sich nicht mehr über den Kartenrand hinausschieben.

## [0.1.1] – 2026-10-29

### Geändert
- Ebenen-Menü schließt sich bei Klick außerhalb.
- Markierte Länder: Fläche nur noch leicht transparent getönt (Relief/Satellit scheinen durch), Rand deutlich kräftiger.

## [0.1.0] – 2026-10-29

### Neu
- 3D-Globus (Three.js, eigener Shader) mit weichem Übergang zur flachen **Equal-Earth-Karte** (Taste `M`).
- Drehen, Zoomen, Pinch, Doppelklick-Zoom, Schwung; Sprung auf 11 Regionen mit Kamerafahrt.
- Basiskarten: **Politisch**, **Physisch (Relief)**, **Satellit**, **Nachtlichter**, **Wissens-Globus**.
  Überlagerungen: Ländergrenzen (3 Detailstufen), Gradnetz mit Äquator, Wende- und Polarkreisen, Ländernamen, Hauptstädte.
- Themenpaket **Länder & Hauptstädte**: 193 UN-Mitglieder + 5 gekennzeichnete Sonderfälle
  (Kosovo, Taiwan, Palästinensische Gebiete, Vatikanstadt, Westsahara), Stand Oktober 2026.
- Vier Abfragerichtungen: Land → Hauptstadt, Hauptstadt → Land, Land zeigen, Land erkennen.
- Spielmodi: **Karteikarten**, **Auswahl** (kluge Ablenker: Nachbarn, Region, ähnliche Namen), **Eintippen**
  (Tippfehler-Toleranz je Stufe, Umlaut-/ß-Ersatz, Alternativnamen, Erklärungen bei typischen Verwechslungen),
  **Wo liegt …?** (Punkte nach Entfernung), **Heiß & Kalt** (Bonus).
- Filter nach Modus, Richtung, Regionen, Schwierigkeit, Auswahl (Wiederholen/Neu/Zufall) und Länge.
- Lernkurve: **Leitner** mit 5 Kästen; jede Antwort wird zusätzlich als Note protokolliert (FSRS-tauglich).
- Gamification: XP, Level, Serie mit Frostschutz, Wissens-Globus, Konfetti bei Level-Aufstieg/perfekter Runde, Klänge.
- Vier Stufen: Entdecker (8+), Fortgeschritten, Profi, Weltmeister (mit abschaltbarem Zeitlimit); Vorschlag zum Hoch-/Runterstufen.
- Mehrere **Spielerprofile**, Speicherung in IndexedDB, **Export/Import als JSON**.
- Hell/Dunkel (Knopf oben oder Taste `D`), farbenblind-sichere Palette, ruhiger Modus ohne Effekte, Tastaturbedienung,
  Screenreader-Ansagen, Touch-Bedienung.
- Eine einzige `index.html` – startet per Doppelklick, komplett offline.
