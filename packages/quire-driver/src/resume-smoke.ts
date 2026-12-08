import { existsSync, readFileSync } from 'node:fs';
import { JsonRpcClient, spawnAppServer } from './rpc.ts';
import { CodexThread } from './session.ts';

const mapFile = process.env.QUIRE_MAP ?? '/var/lib/codex/home/quire-smoke/threads.json';
if (!existsSync(mapFile)) throw new Error(`no map file: ${mapFile}`);
const map = JSON.parse(readFileSync(mapFile, 'utf8')) as any;
const entries = Object.entries(map.bindings ?? {}) as Array<[string, any]>;
if (entries.length === 0) throw new Error('map has no bindings');
const [sessionId, binding] = entries[0]!;
console.log('session:', sessionId, 'thread:', binding.threadId);

const child = spawnAppServer(process.env.CODEX_BIN ?? 'codex', process.env.CODEX_HOME ?? '/tmp/quire-smoke-home');
child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
const rpc = new JsonRpcClient(child, 60_000);
const init = await rpc.request('initialize', {
  clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' },
  capabilities: { experimentalApi: true },
});
console.log('initialize:', (init as any).userAgent);
rpc.notify('initialized');
const thread = await CodexThread.resume(rpc, binding.threadId, binding.cwd);
console.log('resumed:', thread.id);
rpc.close();
