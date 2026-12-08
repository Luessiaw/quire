import { TurnProjector } from './dsh-events.ts';

const projector = new TurnProjector('thread-1', 1, { provider: 'codex', model: 'gpt-test' });
const events = [...projector.start()];
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'po' } });
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'ng' } });
events.push(...projector.finish({ turnId: 'turn-1', status: 'completed', text: 'pong' }));
console.log(JSON.stringify(events, null, 2));
const assistant = events.find((event) => event.type === 'assistant/message');
if (!assistant) throw new Error('missing assistant/message');
const message = assistant.data.message as any;
if (message.content[0]?.text !== 'pong') throw new Error('text mismatch');
console.log('dsh-events: ok');
