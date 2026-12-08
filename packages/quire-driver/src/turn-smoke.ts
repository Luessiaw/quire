import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { JsonRpcClient, spawnAppServer } from './rpc.ts';
import { CodexThread } from './session.ts';

const binary = process.env.CODEX_BIN ?? 'codex';
const home = process.env.CODEX_HOME ?? '/tmp/quire-smoke-home';
const child = spawnAppServer(binary, home);
child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
const rpc = new JsonRpcClient(child, 120_000);
console.error('auth:', existsSync(join(home, '.codex', 'auth.json')) || existsSync(join(home, 'auth.json')));
rpc.onNotification((message) => console.error('[notify]', message.method, JSON.stringify(message.params).slice(0, 400)));

const init = await rpc.request('initialize', {
  clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' },
  capabilities: { experimentalApi: true },
});
console.log('initialize:', JSON.stringify(init));
rpc.notify('initialized');

const thread = await CodexThread.start(rpc, process.cwd());
console.log('thread:', thread.id);
const result = await thread.prompt('Reply with exactly one word: pong');
console.log('turn:', JSON.stringify(result));
rpc.close();
