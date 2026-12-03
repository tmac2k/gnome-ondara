#!/usr/bin/env bash
# Compile TypeScript to readable ES modules and assemble the extension in build/.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf build
node scripts/gen-themes.mjs
npx tsc -p tsconfig.json
rm -f build/env.d.js build/env.js

node --input-type=module -e "import {bundledPalettes} from './build/core/menu/palette.js'; console.log(JSON.stringify(bundledPalettes()));" | python3 scripts/build-app-themes.py build/app-themes

cp metadata.json stylesheet.css build/
cp -r icons build/
mkdir -p build/schemas
cp schemas/*.gschema.xml build/schemas/
glib-compile-schemas --strict build/schemas

echo "Built extension in build/"
