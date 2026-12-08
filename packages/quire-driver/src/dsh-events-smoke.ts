import { TurnProjector } from './dsh-events.ts';

const projector = new TurnProjector('thread-1', 1, { provider: 'codex', model: 'gpt-test' });
const events = [...projector.start()];
events.push(...projector.ingest({ method: 'item/started', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', command: 'pwd', cwd: '/work' } } }).events);
projector.ingest({ method: 'item/commandExecution/outputDelta', params: { threadId: 'thread-1', itemId: 'cmd-1', delta: '/work\n' } });
events.push(...projector.ingest({ method: 'item/completed', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', exitCode: 0 } } }).events);
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'po' } });
projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'ng' } });
events.push(...projector.finish({ turnId: 'turn-1', status: 'completed', text: 'pong' }));
console.log(JSON.stringify(events, null, 2));
const assistant = events.find((event) => event.type === 'assistant/message');
if (!assistant) throw new Error('missing assistant/message');
const message = assistant.data.message as any;
if (message.content[0]?.text !== 'pong') throw new Error('text mismatch');
if (!events.some((event) => event.type === 'tool/call')) throw new Error('missing tool/call');
if (!events.some((event) => event.type === 'tool/result')) throw new Error('missing tool/result');
console.log('dsh-events: ok');
