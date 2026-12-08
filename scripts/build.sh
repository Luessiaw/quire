#!/usr/bin/env bash
# Quire's own build: no DSH root build, no native/desktop/Electron.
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

echo "==> build vendor libraries"
vendor_refs=()
for d in vendor/*/; do
  [ -f "${d}tsconfig.json" ] && vendor_refs+=("${d}tsconfig.json")
done
if [ ${#vendor_refs[@]} -gt 0 ]; then
  ./node_modules/.bin/tsc -b "${vendor_refs[@]}"
fi

echo "==> compile host projects (desktop excluded)"
python3 "$ROOT/scripts/refs.py" tsconfig.host.json > /tmp/quire-host-refs.txt
./node_modules/.bin/tsc -b $(tr '\n' ' ' < /tmp/quire-host-refs.txt)

echo "==> bundle host packages"
./node_modules/.bin/tsdown --config-loader native --env.DSH_BUILD_FACE host

echo "==> compile client projects (desktop excluded)"
python3 "$ROOT/scripts/refs.py" tsconfig.client.json > /tmp/quire-client-refs.txt
./node_modules/.bin/tsc -b $(tr '\n' ' ' < /tmp/quire-client-refs.txt)

echo "==> bundle client packages"
./node_modules/.bin/tsdown --config-loader native --env.DSH_BUILD_FACE client

echo "==> build web"
"$PNPM" --filter @deepseek-ai/dsh-web-frontend run build

echo "==> done: $V/apps/web/dist"
