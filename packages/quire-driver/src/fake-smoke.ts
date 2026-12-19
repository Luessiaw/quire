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
console.log('limits:', JSON.stringify(await runner.rateLimits()));
await runner.create('session-1', '/work', { model: 'fake-model', reasoningEffort: 'high' });
const live: any[] = [];
const outcome = await runner.turn('session-1', 'run pwd', 1, undefined, (event) => live.push(event));
console.log('turn:', outcome.status, JSON.stringify(outcome.text));
console.log('live:', live.map((event) => event.type).join(', '));
console.log('events:', outcome.events.map((event) => event.type).join(', '));
const beforeSecond = live.length;
const second = await runner.turn('session-1', 'run pwd again', 2, undefined, () => {});
console.log('turn2:', second.status, JSON.stringify(second.text));
if (live.length !== beforeSecond) throw new Error('previous turn projector is still listening');
const third = await runner.turn('session-1', 'mcp-elicitation', 3, undefined, () => {});
console.log('turn3:', third.status, JSON.stringify(third.text));
if (!third.text.includes('elicitation declined')) throw new Error('MCP elicitation was not declined');

function waitForTurnStarted(): Promise<void> {
  return new Promise((resolve) => {
    const off = rpc.onNotification((message) => {
      if (message.method !== 'turn/started') return;
      off();
      resolve();
    });
  });
}

const started4 = waitForTurnStarted();
const longSteer = runner.turn('session-1', 'long-turn', 4, undefined, () => {});
await started4;
if (!(await runner.steer('session-1', 'redirect'))) throw new Error('steer was not accepted');
const steered = await longSteer;
console.log('turn4:', steered.status, JSON.stringify(steered.text));
if (steered.status !== 'completed' || !steered.text.includes('steered:redirect')) {
  throw new Error('steer did not reach the active turn');
}

const started5 = waitForTurnStarted();
const longInterrupt = runner.turn('session-1', 'long-turn', 5, undefined, () => {});
await started5;
await runner.interrupt('session-1');
const interrupted = await longInterrupt;
console.log('turn5:', interrupted.status, JSON.stringify(interrupted.text));
if (interrupted.status !== 'interrupted') throw new Error('interrupt did not stop the turn');

const resumed = await new CodexRunner(rpc, map, {}).resume('session-1');
console.log('resumed:', resumed.threadId);
if (resumed.threadId !== 'thread-1') throw new Error('resume mismatch');
if (!live.some((event) => event.type === 'tool/call')) throw new Error('missing tool/call');
if (!live.some((event) => event.type === 'tool/result')) throw new Error('missing tool/result');
rpc.close();
