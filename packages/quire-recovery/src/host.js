// One-off Quire recovery plugin. Reads exported Codex thread JSON and appends
// user/assistant messages to the matching DSH session through the persistence
// handle. It skips a session that already contains messages.
import { readFileSync } from 'node:fs';

export const name = 'quire-recovery';

function textContent(item) {
  return Array.isArray(item.content)
    ? item.content
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => ({ type: 'text', text: part.text }))
    : [];
}

function historyEvents(thread) {
  const events = [];
  let turnNumber = 0;
  for (const turn of thread.turns ?? []) {
    const users = [];
    const assistants = [];
    for (const item of turn.items ?? []) {
      if (item.type === 'userMessage') {
        const content = textContent(item);
        if (content.length > 0) users.push({ id: item.id || `recovery_user_${turnNumber + 1}_${users.length}`, content });
      } else if (item.type === 'agentMessage' && typeof item.text === 'string' && item.text.trim()) {
        assistants.push(item.text);
      }
    }
    if (users.length === 0 && assistants.length === 0) continue;
    turnNumber += 1;
    for (const user of users) {
      events.push({ type: 'user/message', surfaceOp: 'append', data: {
        id: user.id, role: 'user', source: { kind: 'user' }, content: user.content,
      } });
    }
    events.push({ type: 'turn/start', data: { turn: turnNumber } });
    events.push({ type: 'step/start', data: { turn: turnNumber, step: 1 } });
    if (assistants.length > 0) {
      events.push({ type: 'assistant/message', surfaceOp: 'append', data: {
        turn: turnNumber,
        step: 1,
        message: {
          id: `recovery_assistant_${turnNumber}`,
          role: 'assistant',
          content: [{ type: 'text', text: assistants.join('\n\n') }],
          source: { kind: 'model', provider: thread.modelProvider || 'codex', model: thread.model || 'codex' },
        },
        stream: [],
      } });
    }
    events.push({ type: 'step/end', data: { turn: turnNumber, step: 1 } });
    const reason = turn.status === 'completed'
      ? { kind: 'completed' }
      : turn.status === 'interrupted'
        ? { kind: 'interrupted' }
        : { kind: 'error', error: { message: turn.status || 'failed', code: 'UNKNOWN' } };
    events.push({ type: 'turn/end', data: { turn: turnNumber, reason } });
  }
  return events;
}

async function recoverOne(scope, target, allowCreate) {
  const { sessionId, historyFile } = target;
  const payload = JSON.parse(readFileSync(historyFile, 'utf8'));
  const thread = payload.thread;
  if (!thread) throw new Error(`no thread in ${historyFile}`);
  if (scope.sessions.get(sessionId)) throw new Error(`session already live: ${sessionId}`);
  let handle;
  let session;
  let baseCount = 0;
  try {
    handle = await scope.sessionPersistence.open(sessionId, 'write');
    const cold = await handle.read(0, undefined);
    if (cold.events.some((event) => event.type === 'user/message')) {
      await handle.close();
      return { sessionId, skipped: true, events: cold.events.length };
    }
    baseCount = cold.events.length;
    session = scope.sessions.prepare(sessionId, {
      seed: cold.events,
      meta: structuredClone(handle.header),
      inheritedEventCount: handle.inheritedEventCount,
      eventState: cold.eventState,
    });
  } catch (error) {
    if (!allowCreate || handle) throw error;
    const prepared = scope.sessions.prepare(sessionId, {
      meta: { cwd: thread.cwd || '/', createdAt: thread.createdAt ? thread.createdAt * 1000 : Date.now() },
    });
    handle = await scope.sessionPersistence.create(prepared.header, { inheritedEventCount: 0 });
    session = prepared;
    baseCount = 0;
  }
  for (const event of historyEvents(thread)) {
    if (event.surfaceOp) session.append(event.type, event.data, { surfaceOp: event.surfaceOp });
    else session.append(event.type, event.data);
  }
  const added = session.snapshotEvents(baseCount);
  await handle.append(added);
  await handle.flush();
  await handle.close();
  try {
    const table = scope.sessionProjectionCache?.table;
    if (table) await table.delete(sessionId);
    updateSnapshot(scope, session, sessionId);
  } catch (error) {
    console.error(`[quire-recovery] cache update failed ${sessionId}: ${String(error)}`);
  }
  return { sessionId, skipped: false, events: added.length };
}

function updateSnapshot(scope, session, sessionId) {
  try {
    scope.sessionProjectionCache?.coldSnapshot?.(session, session.inheritedEventCount, session.snapshotEvents());
  } catch (error) {
    console.error(`[quire-recovery] snapshot failed ${sessionId}: ${String(error)}`);
  }
}

export function apply(ctx, config = {}) {
  const targets = Array.isArray(config.targets) ? config.targets : [];
  if (targets.length === 0) return;
  ctx.inject(['sessions', 'sessionPersistence', 'sessionProjectionCache'], (scope) => {
    void (async () => {
      for (const target of targets) {
        try {
          const result = await recoverOne(scope, target, config.allowCreate === true);
          console.error(`[quire-recovery] ${JSON.stringify(result)}`);
        } catch (error) {
          console.error(`[quire-recovery] failed ${target?.sessionId}: ${String(error)}`);
        }
      }
    })();
  });
}
