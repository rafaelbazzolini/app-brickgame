#!/usr/bin/env bash
set -euo pipefail

output_dir="${1:?Pass an output directory}"
mkdir -p "$output_dir"
output_dir="$(cd "$output_dir" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
revision="${BRICK_REVISION:-${GITHUB_SHA:-}}"
if [[ -z "$revision" ]]; then revision="$(git rev-parse HEAD 2>/dev/null || echo bundled)"; fi
printf '%s\n' "$revision" > "$output_dir/revision.txt"
cp index.html style.css "$output_dir/"
sed -i.bak '/src="game-config.js"/d' "$output_dir/index.html"
rm "$output_dir/index.html.bak"

npm install --prefix "$work" --no-audit --no-fund --no-save \
  @babel/core@7.26.10 @babel/cli@7.26.4 @babel/preset-env@7.26.9 core-js@3.40.0 esbuild@0.25.1
cp android/babel.config.json "$work/"
cat game-config.js game.js > "$work/game.js"
(
  cd "$work"
  ./node_modules/.bin/babel game.js -o compatible.js
  ./node_modules/.bin/esbuild compatible.js --bundle --target=chrome44 --outfile="$output_dir/game.js"
)
