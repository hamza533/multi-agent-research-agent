#!/usr/bin/env bash
# Render QA stills from one bundle: ./qa.sh <tag> <frame> [<frame>...] -> out/qa/<tag>-f<frame>.png
set -e
tag=$1; shift
mkdir -p out/qa
R="node node_modules/@remotion/cli/remotion-cli.js"
$R bundle src/index.ts --out-dir=/tmp/bundle --log=error >/dev/null
for f in "$@"; do
  timeout 180 $R still /tmp/bundle ScoutShowcase "out/qa/$tag-f$(printf %04d "$f").png" --frame="$f" --browser-executable="$BROWSER" --log=error || echo "frame $f failed"
  echo "done $f"
done
