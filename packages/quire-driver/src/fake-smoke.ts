import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonRpcClient } from './rpc.ts';
import { CodexRunner } from './runner.ts';
import { ThreadMap } from './thread-map.ts';

const script = new URL('../test/fake-codex.mjs', import.meta.url).pathname;
const child = spawn(process.execPath, [script, 'app-server', '--listen', 'stdio://'], { stdio: ['pipe', 'pipe', 'inherit'] });
const rpc = new JsonRpcClient(child as any, 30_000);
const init = await rpc.request('initialize', { clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' }, capabilities: {} });
console.log('initialize:', (init as any).userAgent);
rpc.notify('initialized');

const map = new ThreadMap(join(mkdtempSync(join(tmpdir(), 'quire-fake-')), 'threads.json'));
const runner = new CodexRunner(rpc, map, { provider: 'codex', model: 'fake-model' });
runner.onApproval(async () => 'accept');
console.log('models:', JSON.stringify(await runner.models()));
await runner.create('session-1', '/work', { model: 'fake-model', reasoningEffort: 'high' });
const live: any[] = [];
const outcome = await runner.turn('session-1', 'run pwd', 1, undefined, (event) => live.push(event));
console.log('turn:', outcome.status, JSON.stringify(outcome.text));
console.log('live:', live.map((event) => event.type).join(', '));
console.log('events:', outcome.events.map((event) => event.type).join(', '));
if (!live.some((event) => event.type === 'tool/call')) throw new Error('missing tool/call');
if (!live.some((event) => event.type === 'tool/result')) throw new Error('missing tool/result');
rpc.close();
