#!/bin/sh
# Stellt den Lieferordner zusammen: release/Stadtkarten_Generator
set -e
cd "$(dirname "$0")/.."
R=release/Stadtkarten_Generator
rm -rf release && mkdir -p "$R/_generator"
node build.mjs "$R/index.html"
cp "src/start/Stadtkarten-Generator starten.bat" src/start/server.ps1 "$R/"
cp docs/README.md "$R/README.md"
cp THIRD_PARTY_LICENSES.txt "$R/"
cp package.json package-lock.json build.mjs "$R/_generator/"
mkdir -p "$R/_generator/tests/fixtures"
cp -r src tools "$R/_generator/"
cp tests/*.py tests/*.mjs "$R/_generator/tests/"
cp tests/fixtures/synth_rostock.json "$R/_generator/tests/fixtures/"
cp -r tests/pylib tests/bilder tests/ergebnisse "$R/_generator/tests/"
find "$R" -name "__pycache__" -type d -prune -exec rm -rf {} +
printf 'node_modules/\nout/\n__pycache__/\n*.pyc\n' > "$R/.gitignore"
printf 'node_modules/\nout/\n' > "$R/_generator/.gitignore"
: > "$R/.nojekyll"   # GitHub Pages: Dateien unverändert ausliefern (ohne Jekyll)
echo "fertig:"; du -sh "$R"; find "$R" -type f | sed "s|$R/||" | sort | head -80
