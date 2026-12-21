#!/usr/bin/env bash
# Dev-only: build a codex-owned Quire runtime and run one headless prompt.
# Run this as the codex service user (systemd-run), not from the dsh agent.
set -euo pipefail

SRC=${SRC:-/var/lib/codex/workspace/srv/projects/quire}
DEST=${DEST:-/var/lib/codex/home/quire}
CODEX_HOME_DIR=${CODEX_HOME_DIR:-/var/lib/codex/home/quire-smoke}
DSH_HOME_DIR=${DSH_HOME_DIR:-/var/lib/codex/home/quire-dsh}

echo "==> sync source $SRC -> $DEST"
mkdir -p "$DEST"
rsync -a --delete \
  --exclude node_modules --exclude .git --exclude dist --exclude lib --exclude .pnpm-store --exclude vendor/covro \
  "$SRC/" "$DEST/"

echo "==> write profile patch"
cat > "$DEST/quire-patch.yml" <<YAML
- id: agent-loop
  disabled: true
- insert:
    - id: quire-driver
      name: file://$DEST/packages/quire-driver/dist/plugin.js
      config:
        binary: /opt/covro/node_modules/.bin/codex
        codexHome: $CODEX_HOME_DIR
        mapFile: $CODEX_HOME_DIR/threads.json
        provider: codex
        model: gpt-6.2-sol
- insert:
    - id: quire-web
      name: file://$DEST/packages/quire-web/src/host.js
YAML
if [ "${QUIRE_AUTO_APPROVE:-0}" = "1" ]; then
  cat >> "$DEST/quire-patch.yml" <<YAML
- insert:
    - id: quire-test-approval
      name: file://$DEST/packages/quire-driver/dist/test-approval.js
YAML
fi

echo "==> build Quire (pnpm install + DSH artifacts)"
cd "$DEST"
export PATH=/opt/dsh/node-v24.19.0/bin:$PATH
export PNPM=${PNPM:-/opt/dsh/node-v24.19.0/bin/pnpm}
PNPM_STORE_DIR=/var/lib/codex/home/pnpm-store bash scripts/build.sh

cat > "$DEST/quire-hide.yml" <<'YAML'
- id: ui-goal
  disabled: true
- id: ui-jobs
  disabled: true
- id: ui-schedule
  disabled: true
- id: ui-subagent
  disabled: true
- id: ui-workflow-run
  disabled: true
- id: ui-trajectory
  disabled: true
- id: ui-deliverables
  disabled: true
- id: ui-brand-official
  disabled: true
- id: ui-settings-account
  disabled: true
- id: ui-settings-plugins
  disabled: true
- id: ui-settings-agent-loop
  disabled: true
- id: ui-agent-preset
  disabled: true
- id: ui-settings-subagent
  disabled: true
- id: ui-settings-web-search
  disabled: true
- id: ui-settings-models
  disabled: true
- id: ui-settings-session-log
  disabled: true
- id: ui-plugin-manager
  disabled: true
- id: entry-customization
  disabled: true
- id: ui-sidebar-terminal
  disabled: true
- id: ui-sidebar-browser
  disabled: true
- id: ui-deepseek-model-label-1017
  disabled: true
- id: ui-cordis
  disabled: true
YAML

echo "==> build Quire driver"
cd "$DEST/packages/quire-driver"
"$DEST/vendor/dsh/node_modules/.bin/tsc" -p tsconfig.build.json

if [ "${QUIRE_MODE:-headless}" = "resume" ]; then
  echo "==> resume smoke"
  cd "$DEST/packages/quire-driver"
  exec env \
    HOME=/var/lib/codex/home \
    CODEX_HOME="$CODEX_HOME_DIR" \
    HTTP_PROXY=http://127.0.0.1:7890 \
    HTTPS_PROXY=http://127.0.0.1:7890 \
    ALL_PROXY=http://127.0.0.1:7890 \
    NO_PROXY=localhost,127.0.0.1,::1 \
    /opt/codex-web/runtime/node dist/resume-smoke.js
fi

if [ "${QUIRE_MODE:-headless}" = "web" ]; then
  echo "==> web server"
  cd "$DEST/vendor/dsh"
  mkdir -p "$DSH_HOME_DIR"
  exec env \
    HOME=/var/lib/codex/home \
    DSH_HOME="$DSH_HOME_DIR" \
    CODEX_HOME="$CODEX_HOME_DIR" \
    HTTP_PROXY=http://127.0.0.1:7890 \
    HTTPS_PROXY=http://127.0.0.1:7890 \
    ALL_PROXY=http://127.0.0.1:7890 \
    NO_PROXY=localhost,127.0.0.1,::1 \
    /opt/codex-web/runtime/node apps/cli/lib/bin.js \
      --profile web --patch "$DEST/quire-patch.yml" --patch "$DEST/quire-hide.yml" \
      --host "${QUIRE_HOST:-100.79.195.9}" \
      --port "${QUIRE_PORT:-8105}" --no-open \
      --public-url "${QUIRE_PUBLIC_URL:-http://luessiaw-server.tail31ef0b.ts.net:8105}" \
      --trusted-host "${QUIRE_TRUSTED_HOST:-luessiaw-server.tail31ef0b.ts.net:8105}"
fi

echo "==> headless prompt"
cd "$DEST/vendor/dsh"
mkdir -p "$DSH_HOME_DIR"
HOME=/var/lib/codex/home \
DSH_HOME="$DSH_HOME_DIR" \
CODEX_HOME="$CODEX_HOME_DIR" \
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
ALL_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1,::1 \
  /opt/codex-web/runtime/node apps/cli/lib/bin.js \
    --profile headless --patch "$DEST/quire-patch.yml" --patch "$DEST/quire-hide.yml" \
    "${QUIRE_TASK:-Reply with exactly one word: pong}"
