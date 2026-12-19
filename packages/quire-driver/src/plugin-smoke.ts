import { QuireFactory } from './plugin.ts';
import type { CodexRunner } from './runner.ts';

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
const fakeRunner = {
  async create() { return { threadId: 'thread-1' }; },
  async resume() { return { threadId: 'thread-1', cwd: '/work' }; },
  async interrupt() {},
  async turn(_sessionId: string, _text: string, _turn: number, onDelta?: (delta: string, time: number) => void) {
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
await dispose();
if (!handleClosed) throw new Error('dispose must close the persistence handle');
console.log('plugin: ok');
