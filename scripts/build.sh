#!/usr/bin/env bash
# Compile TypeScript to readable ES modules and assemble the extension in build/.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf build
npx tsc -p tsconfig.json
rm -f build/env.d.js build/env.js

cp metadata.json stylesheet.css build/
mkdir -p build/schemas
cp schemas/*.gschema.xml build/schemas/
glib-compile-schemas --strict build/schemas

echo "Built extension in build/"
