#!/usr/bin/env bash
# ORBIS – Release-Paket: packt die gebaute ORBIS.html mit Liesmich, Changelog und Quellen in ein ZIP
# Version 1.1 – Änderungshistorie:
# 1.1 (2026-12-27) Release-Text auf Englisch; optional 4. Argument: Changelog für den Release-Text (beim Nachholen der aktuelle)
# 1.0 (2026-12-27) Erstfassung (für .github/workflows/release.yml, läuft auch lokal unter Linux/Git-Bash)
#
# Aufruf:  tools/package.sh <quellordner> <tag vX.Y.Z> <ausgabeordner> [changelog für den Release-Text]
#   <quellordner> muss gebaut sein (npm run build → dist/index.html).
# Ergebnis in <ausgabeordner>: orbis-X.Y.Z.zip, orbis-X.Y.Z.zip.sha256, notes.md (Text der Release-Seite)
set -euo pipefail

src=${1:?Quellordner fehlt}; tag=${2:?Tag fehlt}; out=${3:?Ausgabeordner fehlt}; notesfrom=${4:-$1/CHANGELOG.md}
fail() { echo "::error::Packen: $*"; exit 1; }

[[ $tag =~ ^v([0-9]+\.[0-9]+\.[0-9]+)$ ]] || fail "kein Versions-Tag: $tag"
ver=${BASH_REMATCH[1]}
pkgver=$(node -p "require('./$src/package.json').version" 2>/dev/null || sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$src/package.json" | head -1)
[[ $pkgver == "$ver" ]] || fail "package.json hat Version $pkgver, Tag ist $tag"

html="$src/dist/index.html"
[[ -f $html ]] || fail "$html fehlt (Build gelaufen?)"
size=$(stat -c %s "$html")
(( size > 1000000 )) || fail "$html ist nur $size Bytes groß – Build unvollständig?"
grep -q '<canvas\|three' "$html" || fail "$html sieht nicht nach ORBIS aus"
grep -qE '<script[^>]+src=|<link[^>]+href="\./' "$html" && fail "$html lädt Dateien nach – muss eine einzige Datei sein"

name="orbis-$ver"
rm -rf "$out/$name" "$out/$name.zip" "$out/$name.zip.sha256" "$out/notes.md"
mkdir -p "$out/$name"
cp "$html" "$out/$name/ORBIS.html"
cp "$src/CHANGELOG.md" "$out/$name/CHANGELOG.md"

# Quellen und Lizenzen: Abschnitt 4 aus BERICHT.md plus die mitgelieferten Schriften und Flaggen
{
  echo "# ORBIS $ver – Quellen und Lizenzen"
  echo
  awk '/^## 4\. /{f=1; next} f && /^## /{exit} f' "$src/BERICHT.md"
  echo
  echo "In ORBIS.html außerdem enthalten: Schriften Figtree und Young Serif (SIL Open Font License 1.1),"
  echo "Flaggen aus flag-icons (MIT)."
} > "$out/$name/QUELLEN.md"
grep -q 'Natural Earth' "$out/$name/QUELLEN.md" || fail "Abschnitt 4 (Datenquellen) in BERICHT.md nicht gefunden"

cat > "$out/$name/LIESMICH.txt" <<EOF
ORBIS $ver – Geografie lernen mit einem 3D-Globus

Spielen: ORBIS.html doppelklicken. Mehr braucht es nicht – keine Installation, kein Konto,
kein Internet. Läuft in jedem aktuellen Browser mit WebGL (Chrome, Edge, Firefox, Safari),
auch auf dem Tablet.

Der Fortschritt wird im Browser gespeichert, getrennt pro Browser und Gerät.
Sichern oder umziehen: Einstellungen > Sichern (Export) / Wiederherstellen (Import).
Neue Version: vorher sichern (Export), dann die alte ORBIS.html durch die neue ersetzen
(gleicher Ordner, gleicher Name) und im selben Browser öffnen. Fehlt danach der
Fortschritt, mit Wiederherstellen (Import) zurückholen.

Neu in dieser Version: CHANGELOG.md (auf Englisch)
Quellen und Lizenzen: QUELLEN.md
EOF

(cd "$out" && TZ=UTC zip -qrX9 "$name.zip" "$name")
(cd "$out" && sha256sum "$name.zip" > "$name.zip.sha256")

# Text der Release-Seite (Englisch): Abschnitt dieser Version aus dem Changelog
notes=$(awk -v v="$ver" '$0 ~ "^## \\[" v "\\]"{f=1; next} f && /^## \[/{exit} f' "$notesfrom")
[[ -n ${notes//[[:space:]]/} ]] || fail "kein Abschnitt [$ver] in $notesfrom"
{
  echo "**How to play:** unzip and double-click \`ORBIS.html\` – runs offline in any current browser. The game is in German."
  echo
  echo "$notes"
  echo
  echo "SHA-256 of \`$name.zip\`: \`$(cut -d' ' -f1 "$out/$name.zip.sha256")\`"
} > "$out/notes.md"
rm -rf "${out:?}/$name"

echo "Paket: $out/$name.zip ($(stat -c %s "$out/$name.zip") Bytes)"
cat "$out/$name.zip.sha256"
