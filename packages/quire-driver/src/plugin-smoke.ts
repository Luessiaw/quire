import { QuireFactory } from './plugin.ts';
import type { CodexRunner } from './runner.ts';
import { quotaUiScript } from './quota-ui-script.ts';

new Function(quotaUiScript);
if (!quotaUiScript.includes('剩余额度') || !quotaUiScript.includes('刷新时间')) {
  throw new Error('quota UI script must include the meter label and reset-time tooltip');
}
const appended: any[] = [];
let seq = 0;
const session = {
  header: { id: 'session-1' },
  inheritedEventCount: 0,
  get seq() { return seq; },
  snapshotEvents() { return [{ type: 'session/end-seed', data: {} }]; },
  append(type: string, data: any) { appended.push({ type, data }); seq += 1; },
};
const sessions = {
  prepare() { return session; },
  enter() { return () => {}; },
  announce() {},
  create: () => session,
  get: () => session,
};
const ownerCtx = { sessions };
let longTurnNumber = 0;
let resolveLongTurn: (() => void) | undefined;
const longEnteredWaiters: Array<() => void> = [];
function waitForLongEntered(): Promise<void> { return new Promise((resolve) => longEnteredWaiters.push(resolve)); }
const fakeRunner = {
  async create() { return { threadId: 'thread-1' }; },
  async resume() { return { threadId: 'thread-1', cwd: '/work' }; },
  async interrupt() {},
  flushAssistantText() {
    return [{
      type: 'assistant/message',
      data: {
        turn: longTurnNumber, step: 1,
        stream: [{ type: 'text-chunks', time0: 1, index: 0, dt: [], texts: ['before '] }],
        message: {
          id: 'flushed', role: 'assistant',
          content: [{ type: 'text', text: 'before ' }],
          source: { kind: 'model', provider: 'codex', model: 'm' },
        },
      },
    }];
  },
  async steer() {
    setTimeout(() => {
      const resolve = resolveLongTurn;
      resolveLongTurn = undefined;
      resolve?.();
    }, 0);
    return true;
  },
  async turn(
    _sessionId: string,
    text: string,
    turn: number,
    onDelta?: (delta: string, time: number) => void,
    onEvent?: (event: any) => void,
  ) {
    if (text === 'queued') {
      onDelta?.('queued ', 1);
      onDelta?.('done', 2);
      return {
        threadId: 'thread-1', turnId: `turn-${turn}`, status: 'completed', text: 'queued done',
        events: [
          { type: 'turn/start', data: { turn } },
          { type: 'step/start', data: { turn, step: 1 } },
          { type: 'assistant/message', data: { turn, step: 1, message: { id: 'queued', role: 'assistant', content: [{ type: 'text', text: 'queued done' }], source: { kind: 'model', provider: 'codex', model: 'm' } }, stream: [{ type: 'text-chunks', time0: 1, index: 0, dt: [], texts: ['queued ', 'done'] }] } },
          { type: 'step/end', data: { turn, step: 1 } },
          { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
        ],
      };
    }
    if (text === 'long') {
      longTurnNumber = turn;
      onDelta?.('before ', 1);
      const done = new Promise<void>((resolve) => { resolveLongTurn = resolve; });
      for (const resolve of longEnteredWaiters.splice(0)) resolve();
      await done;
      onDelta?.('after ', 2);
      return {
        threadId: 'thread-1', turnId: `turn-${turn}`, status: 'completed', text: 'after ',
        events: [
          { type: 'turn/start', data: { turn } },
          { type: 'step/start', data: { turn, step: 1 } },
          { type: 'assistant/message', data: { turn, step: 1, message: { id: 'after', role: 'assistant', content: [{ type: 'text', text: 'after ' }], source: { kind: 'model', provider: 'codex', model: 'm' } }, stream: [{ type: 'text-chunks', time0: 2, index: 0, dt: [], texts: ['after '] }] } },
          { type: 'step/end', data: { turn, step: 1 } },
          { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
        ],
      };
    }
    if (text === 'tool') {
      const callId = 'call-tool';
      const preamble = 'pre ';
      onDelta?.(preamble, 1);
      onEvent?.({
        type: 'assistant/message',
        data: {
          turn, step: 1,
          stream: [{ type: 'text-chunks', time0: 1, index: 0, dt: [], texts: [preamble] }],
          message: {
            id: 'tool-advert', role: 'assistant',
            content: [{ type: 'text', text: preamble }, { type: 'tool-call', id: callId, name: 'bash', arguments: '{}' }],
            source: { kind: 'model', provider: 'codex', model: 'm' },
          },
        },
      });
      onEvent?.({ type: 'tool/call', data: { turn, step: 1, callId, name: 'bash', arguments: '{}' } });
      onEvent?.({
        type: 'tool/result',
        data: { turn, step: 1, message: { id: 'tool-result', role: 'tool', source: { kind: 'tool', callId }, toolCallId: callId, content: [{ type: 'text', text: 'out' }] } },
      });
      onDelta?.('pong', 2);
      return {
        threadId: 'thread-1', turnId: `turn-${turn}`, status: 'completed', text: 'pre pong',
        events: [
          { type: 'turn/start', data: { turn } },
          { type: 'step/start', data: { turn, step: 1 } },
          { type: 'assistant/message', data: { turn, step: 1, message: { id: 'final', role: 'assistant', content: [{ type: 'text', text: 'pong' }], source: { kind: 'model', provider: 'codex', model: 'm' } }, stream: [{ type: 'text-chunks', time0: 2, index: 0, dt: [], texts: ['pong'] }] } },
          { type: 'step/end', data: { turn, step: 1 } },
          { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
        ],
      };
    }
    for (const [index, delta] of ['p', 'o', 'n', 'g'].entries()) onDelta?.(delta, index + 1);
    return {
      threadId: 'thread-1', turnId: 'turn-1', status: 'completed', text: 'pong',
      events: [
        { type: 'turn/start', data: { turn: 1 } },
        { type: 'step/start', data: { turn: 1, step: 1 } },
        { type: 'assistant/message', data: { turn: 1, step: 1, message: { id: 'm', role: 'assistant', content: [{ type: 'text', text: 'pong' }], source: { kind: 'model', provider: 'codex', model: 'm' } }, stream: [] } },
        { type: 'step/end', data: { turn: 1, step: 1 } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ],
    };
  },
} as unknown as CodexRunner;

const frames: any[] = [];
const createdHeaders: any[] = [];
const seedAppended: any[] = [];
let handleClosed = false;
const persistence = {
  async create(header: any) {
    createdHeaders.push(header);
    return {
      async append(events: any[]) { seedAppended.push(...events); },
      async close() { handleClosed = true; },
    };
  },
};
const factoryCtx = {
  sessions: ownerCtx.sessions,
  agents: { enter() {}, async announce() {} },
  get(name: string) { return name === 'sessionPersistence' ? persistence : undefined; },
  emit(name: string, payload: any) {
    if (name === 'agent/assistant-stream') frames.push(payload.frame);
  },
};
const factory = new QuireFactory({ runnerFactory: async () => fakeRunner }, factoryCtx);
const { agent, dispose } = await factory.createAgent(ownerCtx, {
  sessionId: 'session-1',
  meta: { cwd: '/work' },
  agentOptions: { model: 'gpt-test' },
});
agent.followup({ content: [{ type: 'text', text: 'hi' }] });
await agent.whenIdle();
console.log('appended:', appended.map((event) => event.type).join(', '));
if (appended.length !== 6) throw new Error('unexpected event count');
console.log('frames:', frames.map((frame) => `${frame.type}@${frame.revision}`).join(', '));
const expectedFrames = ['start@1', 'chunk@2', 'chunk@3', 'chunk@4', 'chunk@5', 'end@6'];
if (JSON.stringify(frames.map((frame) => `${frame.type}@${frame.revision}`)) !== JSON.stringify(expectedFrames)) {
  throw new Error('assistant stream frames must have dense revisions');
}
if (!frames.filter((frame) => frame.type === 'chunk').every((frame) => frame.chunk.index === 0)) {
  throw new Error('text-delta chunk must carry text block index 0');
}
if (frames.at(-1)?.index !== 4) throw new Error('end frame must report four chunks');
if (createdHeaders.length !== 1) throw new Error('creation must take a persistence write handle');
if (seedAppended.length !== 1) throw new Error('pre-publication seed events must be stored');

const beforeSecondFrames = frames.length;
const beforeSecondEvents = appended.length;
agent.followup({ content: [{ type: 'text', text: 'tool' }] });
await agent.whenIdle();
const secondFrames = frames.slice(beforeSecondFrames).map((frame) => `${frame.type}@${frame.revision}`);
console.log('tool frames:', secondFrames.join(', '));
if (JSON.stringify(secondFrames) !== JSON.stringify(['start@7', 'chunk@8', 'end@9', 'start@10', 'chunk@11', 'end@12'])) {
  throw new Error('tool-call assistant message must close one stream and start another');
}
const secondEventTypes = appended.slice(beforeSecondEvents).map((event) => event.type);
console.log('tool events:', secondEventTypes.join(', '));
if (JSON.stringify(secondEventTypes) !== JSON.stringify([
  'user/message', 'turn/start', 'step/start', 'assistant/message', 'tool/call', 'tool/result',
  'assistant/message', 'step/end', 'turn/end',
])) throw new Error('tool-call assistant message ordering is wrong');

const beforeLongFrames = frames.length;
const beforeLongEvents = appended.length;
const steerEntered = waitForLongEntered();
agent.followup({ content: [{ type: 'text', text: 'long' }] });
await steerEntered;
agent.steer({ content: [{ type: 'text', text: 'steer' }] });
await agent.whenIdle();
const longFrames = frames.slice(beforeLongFrames).map((frame) => `${frame.type}@${frame.revision}`);
console.log('steer frames:', longFrames.join(', '));
if (JSON.stringify(longFrames) !== JSON.stringify(['start@13', 'chunk@14', 'end@15', 'start@16', 'chunk@17', 'end@18'])) {
  throw new Error('steer must close the pre-steer stream and start a post-steer stream');
}
const longEventTypes = appended.slice(beforeLongEvents).map((event) => event.type);
console.log('steer events:', longEventTypes.join(', '));
if (JSON.stringify(longEventTypes) !== JSON.stringify([
  'user/message', 'turn/start', 'step/start', 'assistant/message', 'user/message',
  'assistant/message', 'step/end', 'turn/end',
])) throw new Error('steer must commit pre-steer assistant text before the user message');

const beforeQueueFrames = frames.length;
const beforeQueueEvents = appended.length;
const queueEntered = waitForLongEntered();
agent.followup({ content: [{ type: 'text', text: 'long' }] });
await queueEntered;
agent.followup({ content: [{ type: 'text', text: 'queued' }] });
const earlyQueued = appended.slice(beforeQueueEvents).some((event) => event.type === 'user/message'
  && event.data?.content?.[0]?.text === 'queued');
if (earlyQueued) throw new Error('a queued followup must wait for the active turn');
const release = resolveLongTurn;
resolveLongTurn = undefined;
release?.();
await agent.whenIdle();
const queueFrames = frames.slice(beforeQueueFrames).map((frame) => `${frame.type}@${frame.revision}`);
console.log('queue frames:', queueFrames.join(', '));
if (JSON.stringify(queueFrames) !== JSON.stringify([
  'start@19', 'chunk@20', 'chunk@21', 'end@22', 'start@23', 'chunk@24', 'chunk@25', 'end@26',
])) throw new Error('queued followup must start only after the active turn closes');
const queueEventTypes = appended.slice(beforeQueueEvents).map((event) => event.type);
console.log('queue events:', queueEventTypes.join(', '));
if (JSON.stringify(queueEventTypes) !== JSON.stringify([
  'user/message', 'turn/start', 'step/start', 'assistant/message', 'step/end', 'turn/end',
  'user/message', 'turn/start', 'step/start', 'assistant/message', 'step/end', 'turn/end',
])) throw new Error('queued followup event order is wrong');
await dispose();
if (!handleClosed) throw new Error('dispose must close the persistence handle');

const resumedSeed = [{ type: 'permission/preset', data: { preset: 'read-only' } }];
const resumedMarker = { type: 'session/end-seed', data: {}, seq: 1, time: 1 };
const resumedSession = {
  header: { id: 'session-2', cwd: '/work' },
  inheritedEventCount: 0,
  snapshotEvents(offset = 0) { return [resumedSeed[0], resumedMarker].slice(offset); },
  append() {},
};
let openedSessionId: string | undefined;
let openHandleClosed = false;
let resumeSeedMarkerAppended = false;
let resumeAgentEntered = false;
let resumeAgentAnnounced = false;
const resumedSessions = {
  prepare() { return resumedSession; },
  enter() { return () => {}; },
  announce() {},
  get() { return undefined; },
};
const resumePersistence = {
  async open(id: string) {
    openedSessionId = id;
    return {
      header: resumedSession.header,
      inheritedEventCount: 0,
      async read() { return { events: resumedSeed, eventState: {} }; },
      async append(events: any[]) { if (events.some((event) => event.type === 'session/end-seed')) resumeSeedMarkerAppended = true; },
      async flush() {},
      async close() { openHandleClosed = true; },
    };
  },
};
let resumedSettings: any;
const resumeRunner = {
  async resume(_id: string, _cwd: string | undefined, settings: any) {
    resumedSettings = settings;
    return { threadId: 'thread-2', cwd: '/work' };
  },
  async interrupt() {},
} as unknown as CodexRunner;
const resumeCtx = {
  sessions: resumedSessions,
  agents: {
    enter() { resumeAgentEntered = true; return () => {}; },
    async announce() { resumeAgentAnnounced = true; },
  },
  get(name: string) { return name === 'sessionPersistence' ? resumePersistence : undefined; },
  emit() {},
};
const resumeFactory = new QuireFactory({ runnerFactory: async () => resumeRunner }, resumeCtx);
const resumed = await resumeFactory.resume(ownerCtx, { resumeSessionId: 'session-2' });
if (openedSessionId !== 'session-2') throw new Error('resume must open the persisted session');
if (!resumeSeedMarkerAppended) throw new Error('resume must persist the seeded end-seed marker');
if (resumedSettings?.sandbox !== 'read-only') throw new Error('resume must restore the last permission preset');
if (!resumeAgentEntered || !resumeAgentAnnounced) throw new Error('resume must publish the agent');
await resumed.dispose();
if (!openHandleClosed) throw new Error('resume dispose must close the persistence handle');
console.log('plugin: ok');
