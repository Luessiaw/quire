import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin });
let nextRequest = 1000;
const pending = new Map();
let approval;
let longTurnResolve;

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}
function respond(id, result) {
  send({ jsonrpc: '2.0', id, result });
}
function notify(method, params) {
  send({ jsonrpc: '2.0', method, params });
}

async function requestApproval() {
  const id = nextRequest++;
  const answer = new Promise((resolve) => pending.set(id, resolve));
  send({
    jsonrpc: '2.0', id, method: 'item/commandExecution/requestApproval',
    params: { threadId: 'thread-1', turnId: 'turn-1', itemId: 'cmd-1', command: 'pwd', cwd: '/work', reason: 'fake approval' },
  });
  approval = await answer;
  return approval;
}

async function requestElicitation() {
  const id = nextRequest++;
  const answer = new Promise((resolve) => pending.set(id, resolve));
  send({
    jsonrpc: '2.0', id, method: 'mcpServer/elicitation/request',
    params: {
      threadId: 'thread-1', turnId: null, serverName: 'fake',
      mode: 'form', _meta: null, message: 'fake elicitation',
      requestedSchema: { type: 'object', properties: {} },
    },
  });
  return await answer;
}

async function runElicitationTurn() {
  notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'inProgress' } });
  const response = await requestElicitation();
  const declined = response?.action === 'decline' || response?.action === 'cancel';
  notify('item/agentMessage/delta', {
    threadId: 'thread-1', turnId: 'turn-1', itemId: 'msg-1',
    delta: declined ? 'elicitation declined' : 'elicitation accepted',
  });
  notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed' } });
}

async function runLongTurn() {
  notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'inProgress' } });
  const result = await new Promise((resolve) => {
    longTurnResolve = resolve;
    setTimeout(() => {
      if (longTurnResolve === resolve) {
        longTurnResolve = undefined;
        resolve({ kind: 'timeout' });
      }
    }, 15_000);
  });
  if (result.kind === 'steer') {
    notify('item/agentMessage/delta', {
      threadId: 'thread-1', turnId: 'turn-1', itemId: 'msg-1',
      delta: `steered:${result.text}`,
    });
    notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed' } });
  } else if (result.kind === 'interrupt') {
    notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'interrupted' } });
  } else {
    notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'failed' } });
  }
}

async function runTurn() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'inProgress' } });
  notify('item/reasoning/summaryPartAdded', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'reasoning-1', summaryIndex: 0 });
  notify('item/reasoning/summaryTextDelta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'reasoning-1', summaryIndex: 0, delta: 'think ' });
  notify('item/reasoning/summaryTextDelta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'reasoning-1', summaryIndex: 0, delta: 'harder' });
  notify('item/agentMessage/delta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'msg-0', delta: 'pre ' });
  notify('item/started', { threadId: 'thread-1', turnId: 'turn-1', item: { type: 'commandExecution', id: 'cmd-1', command: 'pwd', cwd: '/work' } });
  const decision = await requestApproval();
  const allowed = decision?.decision === 'accept' || decision?.decision === 'acceptForSession';
  notify('item/commandExecution/outputDelta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'cmd-1', delta: allowed ? '/work\n' : '' });
  notify('item/completed', {
    threadId: 'thread-1', turnId: 'turn-1',
    item: { type: 'commandExecution', id: 'cmd-1', exitCode: allowed ? 0 : 1, aggregatedOutput: allowed ? '/work\n' : '' },
  });
  notify('item/agentMessage/delta', { threadId: 'thread-1', turnId: 'turn-1', itemId: 'msg-1', delta: allowed ? 'pong' : 'declined' });
  notify('thread/tokenUsage/updated', {
    threadId: 'thread-1', turnId: 'turn-1',
    tokenUsage: { last: { inputTokens: 100, cachedInputTokens: 80, cacheWriteInputTokens: 0, outputTokens: 2, reasoningOutputTokens: 0, totalTokens: 102 } },
  });
  notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed' } });
}

async function runFileChangeTurn() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'inProgress' } });
  const changes = [{
    path: '/work/a.txt',
    kind: { type: 'update', move_path: null },
    diff: '@@ -1,2 +1,2 @@\n keep\n-old\n+new',
  }];
  notify('item/started', {
    threadId: 'thread-1', turnId: 'turn-1',
    item: { type: 'fileChange', id: 'patch-1', status: 'inProgress', changes },
  });
  notify('item/completed', {
    threadId: 'thread-1', turnId: 'turn-1',
    item: { type: 'fileChange', id: 'patch-1', status: 'completed', changes },
  });
  notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed' } });
}

async function runFileAddTurn() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  notify('turn/started', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'inProgress' } });
  const changes = [{
    path: '/work/added.txt',
    kind: { type: 'add' },
    diff: 'one\ntwo\nthree\n',
  }];
  notify('item/started', {
    threadId: 'thread-1', turnId: 'turn-1',
    item: { type: 'fileChange', id: 'patch-add-1', status: 'inProgress', changes },
  });
  notify('item/completed', {
    threadId: 'thread-1', turnId: 'turn-1',
    item: { type: 'fileChange', id: 'patch-add-1', status: 'completed', changes },
  });
  notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed' } });
}

rl.on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id !== undefined && message.method === undefined) {
    pending.get(message.id)?.(message.result);
    pending.delete(message.id);
    return;
  }
  switch (message.method) {
    case 'initialize':
      respond(message.id, { userAgent: 'fake-codex/0.172.0', codexHome: '/tmp', platformFamily: 'unix', platformOs: 'linux' });
      break;
    case 'initialized':
      break;
    case 'account/rateLimits/read':
      respond(message.id, {
        rateLimits: {
          limitId: 'fake', limitName: 'Fake', usedPercent: 25,
          primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 0 },
          secondary: null, credits: null,
        },
        rateLimitsByLimitId: null,
        ordinaryUsageAllowed: true,
        rateLimitResetCredits: null,
      });
      break;
    case 'model/list':
      respond(message.id, { data: [{
        model: 'fake-model', displayName: 'Fake Model',
        supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }],
        defaultReasoningEffort: 'low',
      }] });
      break;
    case 'thread/start':
      respond(message.id, { thread: { id: 'thread-1' }, model: message.params?.model ?? 'fake-model' });
      break;
    case 'thread/resume':
      if (message.params?.excludeTurns) {
        send({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: 'no rollout found' } });
      } else {
        respond(message.id, { thread: { id: message.params?.threadId ?? 'thread-1' }, model: 'fake-model' });
      }
      break;
    case 'thread/settings/update':
      respond(message.id, {});
      break;
    case 'turn/start': {
      const text = Array.isArray(message.params?.input)
        ? message.params.input.map((block) => block?.text ?? '').join('')
        : '';
      respond(message.id, { turn: { id: 'turn-1' } });
      if (text.includes('mcp-elicitation')) void runElicitationTurn();
      else if (text.includes('long-turn')) void runLongTurn();
      else if (text.includes('file-change')) void runFileChangeTurn();
      else if (text.includes('file-add')) void runFileAddTurn();
      else void runTurn();
      break;
    }
    case 'turn/steer': {
      respond(message.id, {});
      const text = Array.isArray(message.params?.input)
        ? message.params.input.map((block) => block?.text ?? '').join('')
        : '';
      const resolve = longTurnResolve;
      longTurnResolve = undefined;
      resolve?.({ kind: 'steer', text });
      break;
    }
    case 'turn/interrupt':
      respond(message.id, {});
      if (longTurnResolve) {
        const resolve = longTurnResolve;
        longTurnResolve = undefined;
        resolve({ kind: 'interrupt' });
      } else {
        notify('turn/completed', { threadId: 'thread-1', turn: { id: 'turn-1', status: 'interrupted' } });
      }
      break;
    default:
      if (message.id !== undefined) respond(message.id, {});
  }
});
