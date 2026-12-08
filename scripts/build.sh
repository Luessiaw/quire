#!/usr/bin/env bash
# Quire's own build: no DSH root build, no native/desktop/Electron.
# Builds the client libraries and the web app from vendor/dsh.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
V="$ROOT/vendor/dsh"
PNPM=${PNPM:-pnpm}
STORE=${PNPM_STORE_DIR:-$ROOT/.pnpm-store}

[ -d "$V/packages" ] || { echo "vendor/dsh missing" >&2; exit 1; }
[ -f "$V/PIN" ] || { echo "vendor/dsh/PIN missing" >&2; exit 1; }
cd "$V"

if [ ! -d node_modules ]; then
  echo "==> install dependencies"
  "$PNPM" install --store-dir "$STORE" --no-frozen-lockfile --ignore-scripts
fi

echo "==> generate Typert artifacts"
./node_modules/.bin/tsx scripts/generate-typert.ts

echo "==> build Typert generator"
./node_modules/.bin/tsc -b packages/typert/generator/tsconfig.json

echo "==> compile host entry (CLI)"
./node_modules/.bin/tsc -b apps/cli/tsconfig.json

echo "==> compile client projects (desktop excluded)"
python3 - <<'PY' > /tmp/quire-client-refs.txt
import json, re
s = open('tsconfig.client.json', encoding='utf-8').read()
s = re.sub(r'//.*', '', s)
refs = [r['path'] for r in json.loads(s).get('references', []) if 'apps/desktop' not in r['path']]
extra = './packages/experimental/webworker-runtime'
if extra not in refs:
    refs.insert(refs.index('./apps/web'), extra)
print('\n'.join(refs))
PY
./node_modules/.bin/tsc -b $(tr '\n' ' ' < /tmp/quire-client-refs.txt)

echo "==> bundle client packages"
./node_modules/.bin/tsdown --config-loader native --env.DSH_BUILD_FACE client

echo "==> build web"
"$PNPM" --filter @deepseek-ai/dsh-web-frontend run build

echo "==> done: $V/apps/web/dist"
