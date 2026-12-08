import { JsonRpcClient, spawnAppServer } from './rpc.ts';

const binary = process.env.CODEX_BIN ?? 'codex';
const home = process.env.CODEX_HOME ?? '/tmp/quire-smoke-home';
const child = spawnAppServer(binary, home);
child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));

const rpc = new JsonRpcClient(child);
rpc.onNotification((message) => {
  if (message.method === 'account/updated') console.error('[notification]', message.method);
});

const init = await rpc.request('initialize', {
  clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' },
  capabilities: { experimentalApi: true },
});
console.log('initialize:', JSON.stringify(init));
rpc.notify('initialized');

const thread = await rpc.request('thread/start', { cwd: '/tmp' });
console.log('thread:', JSON.stringify(thread).slice(0, 500));

rpc.close();
