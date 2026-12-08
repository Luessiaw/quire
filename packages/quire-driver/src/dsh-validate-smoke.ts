import { TurnProjector } from './dsh-events.ts';

const projector = new TurnProjector('thread-1', 1, { provider: 'codex', model: 'gpt-test' });
const events = [...projector.start()];
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'pong' } });
events.push(...projector.finish({ turnId: 'turn-1', status: 'completed', text: 'pong' }));

const session = await import('../../../vendor/dsh/packages/core/session/lib/types/surface.js') as any;
for (const event of events) {
  session.validateSessionEventData(event, 'quire-driver');
  console.log('valid:', event.type);
}
console.log('dsh-validate: ok');
