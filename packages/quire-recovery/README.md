# Quire recovery plugin

One-off maintenance plugin that replays exported Codex thread history into the
matching DSH session through `sessionPersistence`. It is disabled unless the
host patch supplies targets:

```yaml
- id: quire-recovery
  name: file:///.../packages/quire-recovery/src/host.js
  config:
    targets:
      - sessionId: session-...
        historyFile: /var/lib/codex/workspace/srv/logs/quire-recovery/session-....json
```

For each target it opens the DSH session write handle, skips it when it already
contains `user/message` events, appends `user/message`, turn/step boundaries and
one `assistant/message` per Codex turn, flushes, and clears the stale projection
cache. It never creates a session unless `allowCreate: true` is set.
