import { JsonRpcClient, spawnAppServer } from './rpc.ts';
import { CodexThread } from './session.ts';

const binary = process.env.CODEX_BIN ?? 'codex';
const home = process.env.CODEX_HOME ?? '/tmp/quire-smoke-home';
const child = spawnAppServer(binary, home);
child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
const rpc = new JsonRpcClient(child, 120_000);
rpc.onNotification((message) => console.error('[notify]', message.method));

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
