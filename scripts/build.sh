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

echo "==> install dependencies"
"$PNPM" install --store-dir "$STORE" --no-frozen-lockfile --ignore-scripts

COMMIT=$(sed -n 's/^commit: //p' PIN | head -1)
[ -n "$COMMIT" ] || { echo "PIN has no commit" >&2; exit 1; }

echo "==> build DSH (commit $COMMIT)"
export DSH_CLIENT_TITLE='ChatGPT [Quire]'
DSH_CLIENT_COMMIT_HASH="$COMMIT" "$PNPM" run build --scope artifacts

# Quire brand assets are applied after the upstream web build so the frozen DSH
# source tree stays untouched. The client plugin supplies the live brand slots,
# tokens and visible-copy adapter; these files cover the tab/PWA shell.
cp "$ROOT/packages/quire-web/assets/favicon.svg" "$V/apps/web/dist/favicon.svg"
cp "$ROOT/packages/quire-web/assets/favicon-dark.svg" "$V/apps/web/dist/favicon-dark.svg"
python3 - "$V/apps/web/dist/index.html" "$V/apps/web/dist/manifest.webmanifest" <<'PY'
import json
import re
import sys
from pathlib import Path

index = Path(sys.argv[1])
html = index.read_text()
index.write_text(re.sub(r'<title>.*?</title>', '<title>ChatGPT [Quire]</title>', html, count=1, flags=re.S))

manifest = Path(sys.argv[2])
data = json.loads(manifest.read_text())
data['name'] = 'ChatGPT [Quire]'
data['short_name'] = 'Quire'
manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
PY

echo "==> done: $V/apps/web/dist"
