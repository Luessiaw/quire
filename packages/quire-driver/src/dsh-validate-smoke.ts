import { TurnProjector } from './dsh-events.ts';

const projector = new TurnProjector('thread-1', 1, { provider: 'codex', model: 'gpt-test' });
const events = [...projector.start()];
events.push(...projector.ingest({ method: 'item/started', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', command: 'pwd', cwd: '/work' } } }).events);
projector.ingest({ method: 'item/commandExecution/outputDelta', params: { threadId: 'thread-1', itemId: 'cmd-1', delta: '/work\n' } });
projector.ingest({ method: 'thread/tokenUsage/updated', params: { threadId: 'thread-1', turnId: 'turn-1', tokenUsage: { last: { inputTokens: 1000, cachedInputTokens: 800, cacheWriteInputTokens: 50, outputTokens: 20, reasoningOutputTokens: 5, totalTokens: 875 } } } });
events.push(...projector.ingest({ method: 'item/completed', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', exitCode: 0 } } }).events);
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'pong' } });
events.push(...projector.finish({ turnId: 'turn-1', status: 'completed', text: 'pong' }));

const session = await import('../../../vendor/dsh/packages/core/session/lib/types/surface.js') as any;
for (const event of events) {
  session.validateSessionEventData(event, 'quire-driver');
  console.log('valid:', event.type);
}
console.log('dsh-validate: ok');
