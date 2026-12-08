#!/usr/bin/env bash
# Quire build: one command over the vendored DSH snapshot.
# No DSH download: source lives in vendor/dsh. npm deps come from the lockfile.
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

COMMIT=$(sed -n 's/^commit: //p' PIN | head -1)
[ -n "$COMMIT" ] || { echo "PIN has no commit" >&2; exit 1; }

echo "==> build DSH (commit $COMMIT)"
DSH_CLIENT_COMMIT_HASH="$COMMIT" "$PNPM" run build

echo "==> done: $V/apps/web/dist"
