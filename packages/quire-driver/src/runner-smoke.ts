import { CodexRunner } from './runner.ts';
import { JsonRpcClient, spawnAppServer } from './rpc.ts';
import { ThreadMap } from './thread-map.ts';

const binary = process.env.CODEX_BIN ?? 'codex';
const home = process.env.CODEX_HOME ?? '/tmp/quire-smoke-home';
const child = spawnAppServer(binary, home);
child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
const rpc = new JsonRpcClient(child, 120_000);
const init = await rpc.request('initialize', {
  clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' },
  capabilities: { experimentalApi: true },
});
console.log('initialize:', JSON.stringify(init));
rpc.notify('initialized');

const map = new ThreadMap('/var/lib/codex/home/quire-smoke/threads.json');
const runner = new CodexRunner(rpc, map, { provider: 'codex', model: 'gpt-6.2-sol' });
const { threadId } = await runner.create('session-smoke', process.cwd());
console.log('created:', threadId);
const outcome = await runner.turn('session-smoke', 'Reply with exactly one word: pong');
console.log('turn:', outcome.status, JSON.stringify(outcome.text));
console.log('events:', outcome.events.map((event) => event.type).join(', '));
rpc.close();
