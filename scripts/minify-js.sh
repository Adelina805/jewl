#!/usr/bin/env bash
# Minify production JS from readable sources. Requires network once for npx terser.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
npx --yes terser silver-gl.js -c -m -o silver-gl.min.js
npx --yes terser app.js -c -m -o app.min.js
wc -c silver-gl.js silver-gl.min.js app.js app.min.js
