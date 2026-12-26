#!/bin/bash
# Photographs every environment small, for the studio: public/env/<id>.jpg
set -euo pipefail
cd "$(dirname "$0")/../.."
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
all="$(ls src/render/env | sed 's/\.js$//' | paste -sd, -)"
node tools/lab/shoot.mjs "${1:-$all}" --out "$out" --states full --size 960x600 --scale 1 --at 14 --port 5301
mkdir -p public/env
for file in "$out"/*-full.png; do
  name="$(basename "$file" -full.png)"
  ffmpeg -v error -y -i "$file" -vf scale=480:-1:flags=lanczos -q:v 3 "public/env/$name.jpg"
done
du -sh public/env
