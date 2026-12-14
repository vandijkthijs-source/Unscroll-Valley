#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# Alleen in dit aparte achtergrondproces, na geslaagde scripts. Vermijd vastlopen bij audio-afsluiting.
finish="import os, sys; sys.stdout.flush(); sys.stderr.flush(); os._exit(0)"
source_file=../art/Stadje_Molenwaard_v03.blend
if [ "$#" -gt 0 ]; then source_file=--factory-startup; fi
blender -b -noaudio "$source_file" --python-exit-code 1 --python tools/export_assets.py --python-expr "$finish" -- "$@"
for group in "$@"; do
  [ "$group" != houtstapel ] || continue
  blender -b -noaudio --factory-startup --python-exit-code 1 --python tools/render_icons.py --python-expr "$finish" -- "$group"
done
if [ "$#" = 0 ]; then
  node tools/export-trees.mjs
  blender -b -noaudio --factory-startup --python-exit-code 1 --python tools/render_icons.py --python-expr "$finish"
fi
node tools/test-sitting.mjs
