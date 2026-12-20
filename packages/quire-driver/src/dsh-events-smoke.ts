import { TurnProjector } from './dsh-events.ts';

const { deriveTurnTokenUsage } = await import('../../../vendor/dsh/packages/llm/token-meter/lib/types/client.js') as any;

const projector = new TurnProjector('thread-1', 1, { provider: 'codex', model: 'gpt-test' });
const events = [...projector.start()];
events.push(...projector.ingest({ method: 'item/started', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', command: 'pwd', cwd: '/work' } } }).events);
projector.ingest({ method: 'item/commandExecution/outputDelta', params: { threadId: 'thread-1', itemId: 'cmd-1', delta: '/work\n' } });
projector.ingest({ method: 'thread/tokenUsage/updated', params: { threadId: 'thread-1', turnId: 'turn-1', tokenUsage: { last: { inputTokens: 1000, cachedInputTokens: 800, cacheWriteInputTokens: 50, outputTokens: 20, reasoningOutputTokens: 5, totalTokens: 875 } } } });
events.push(...projector.ingest({ method: 'item/completed', params: { threadId: 'thread-1', item: { type: 'commandExecution', id: 'cmd-1', exitCode: 0 } } }).events);
events.push(...projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'po' } }).events);
events.push(...projector.ingest({ method: 'item/agentMessage/delta', params: { threadId: 'thread-1', delta: 'ng' } }).events);
events.push(...projector.finish({ turnId: 'turn-1', status: 'completed', text: 'pong' }));
console.log(JSON.stringify(events, null, 2));
const assistant = [...events].reverse().find((event) => event.type === 'assistant/message');
if (!assistant) throw new Error('missing assistant/message');
const message = assistant.data.message as any;
if (message.content[0]?.text !== 'pong') throw new Error('text mismatch');
if (!events.some((event) => event.type === 'tool/call')) throw new Error('missing tool/call');
if (!events.some((event) => event.type === 'tool/result')) throw new Error('missing tool/result');
const usage = assistant.data.usage as any;
if (usage?.inputTokens !== 150 || usage?.cacheReadTokens !== 800 || usage?.cacheWriteTokens !== 50 || usage?.outputTokens !== 20) throw new Error('usage mismatch');
const derived = deriveTurnTokenUsage(events as any);
if (derived?.totalTokens !== 1020) throw new Error(`turn usage mismatch: ${JSON.stringify(derived)}`);
console.log('dsh-events: ok');
