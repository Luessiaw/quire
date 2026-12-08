import { QuireFactory } from './plugin.ts';
import type { CodexRunner } from './runner.ts';

const appended: any[] = [];
const session = {
  append(type: string, data: any) { appended.push({ type, data }); },
};
const ownerCtx = {
  sessions: { create: () => session, get: () => session },
};
const fakeRunner = {
  async create() { return { threadId: 'thread-1' }; },
  async resume() { return { threadId: 'thread-1', cwd: '/work' }; },
  async turn() {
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

const factoryCtx = { sessions: ownerCtx.sessions, agents: { enter() {}, async announce() {} }, emit() {} };
const factory = new QuireFactory({ runnerFactory: async () => fakeRunner }, factoryCtx);
const { agent } = await factory.createAgent(ownerCtx, {
  sessionId: 'session-1',
  meta: { cwd: '/work' },
  agentOptions: { model: 'gpt-test' },
});
agent.followup({ content: [{ type: 'text', text: 'hi' }] });
await agent.whenIdle();
console.log('appended:', appended.map((event) => event.type).join(', '));
if (appended.length !== 5) throw new Error('unexpected event count');
console.log('plugin: ok');
