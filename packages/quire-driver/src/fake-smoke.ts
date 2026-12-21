import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonRpcClient } from './rpc.ts';
import { CodexRunner } from './runner.ts';
import { ThreadMap } from './thread-map.ts';

const catalogUrl = new URL('../../../vendor/dsh/packages/session/session-format-catalog/lib/index.js', import.meta.url).href;
const { sessionFormatCatalog } = await import(catalogUrl) as any;
const tokenMeterUrl = new URL('../../../vendor/dsh/packages/llm/token-meter/lib/types/client.js', import.meta.url).href;
const { deriveTurnTokenUsage } = await import(tokenMeterUrl) as any;
const script = new URL('../test/fake-codex.mjs', import.meta.url).pathname;
const child = spawn(process.execPath, [script, 'app-server', '--listen', 'stdio://'], { stdio: ['pipe', 'pipe', 'inherit'] });
const rpc = new JsonRpcClient(child as any, 30_000);
const init = await rpc.request('initialize', { clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' }, capabilities: {} });
console.log('initialize:', (init as any).userAgent);
rpc.notify('initialized');

const map = new ThreadMap(join(mkdtempSync(join(tmpdir(), 'quire-fake-')), 'threads.json'));
const runner = new CodexRunner(rpc, map, { provider: 'codex', model: 'default-model' });
runner.onApproval(async () => 'accept');
console.log('models:', JSON.stringify(await runner.models()));
console.log('limits:', JSON.stringify(await runner.rateLimits()));
await runner.create('session-1', '/work', { model: 'fake-model', reasoningEffort: 'high' });
const threadBeforeSettings = (runner as any).map.get('session-1').threadId;
await runner.updateSettings('session-1', { sandbox: 'read-only', approvalPolicy: 'on-request' });
if ((runner as any).map.get('session-1').threadId !== threadBeforeSettings) {
  throw new Error('permission update must not replace the thread');
}
const live: any[] = [];
const outcome = await runner.turn('session-1', 'run pwd', 1, undefined, (event) => live.push(event));
console.log('turn:', outcome.status, JSON.stringify(outcome.text));
console.log('live:', live.map((event) => event.type).join(', '));
console.log('events:', outcome.events.map((event) => event.type).join(', '));

const finishAt = outcome.events.findIndex((event) => event.type === 'assistant/message');
const formatRows = [
  ...outcome.events.slice(0, finishAt),
  { type: 'user/message', data: { id: 'u1', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'run pwd' }] } },
  ...live,
  ...outcome.events.slice(finishAt),
].map((event: any) => ({
  type: event.type,
  data: event.data,
  ...(event.type === 'user/message' || event.type === 'assistant/message' || event.type === 'tool/result'
    ? { surfaceOp: 'append' }
    : {}),
}));
const advertised = formatRows.find((row: any) => row.type === 'assistant/message'
  && row.data?.message?.content?.some((block: any) => block.type === 'tool-call'));
if (!advertised?.data?.message?.content?.some((block: any) => block.type === 'text' && block.text === 'pre ')) {
  throw new Error('text before a tool call must be committed with the tool-call advertisement');
}
if (!advertised?.data?.message?.content?.some((block: any) => block.type === 'reasoning' && block.text === 'think harder')) {
  throw new Error('reasoning summary must be committed with the assistant message');
}
const assistantRows = formatRows.filter((row: any) => row.type === 'assistant/message');
if (assistantRows.length < 2 || assistantRows[0].data.step === assistantRows[1].data.step) {
  throw new Error('each assistant message must occupy its own step');
}
const turnUsage = deriveTurnTokenUsage(formatRows as any);
if (turnUsage?.totalTokens !== 102 || turnUsage?.uncachedInputTokens !== 20 || turnUsage?.routes?.[0]?.model !== 'fake-model') {
  throw new Error(`per-turn usage mismatch: ${JSON.stringify(turnUsage)}`);
}
console.log('turn usage:', JSON.stringify(turnUsage));
const restore = sessionFormatCatalog.createRestore({
  type: 'session', version: 4, id: 'fake-format', createdAt: 1, delegationDepth: 0, isSeeded: false,
}, { recovery: 'strict', validation: 'current' });
for (const [seq, row] of formatRows.entries()) {
  restore.decodeRow(JSON.parse(JSON.stringify(sessionFormatCatalog.encodeCurrentEvent({ ...row, seq, time: seq + 1 }))));
}
console.log('format: valid events=', restore.finish().events.length);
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

const fileLive: any[] = [];
const fileOutcome = await runner.turn('session-1', 'file-change', 6, undefined, (event) => fileLive.push(event));
const fileCall = fileLive.find((event) => event.type === 'tool/call');
if ((fileCall?.data as any)?.name !== 'edit') throw new Error('file change must use the DSH edit presenter');
const fileArgs = JSON.parse((fileCall?.data as any)?.arguments ?? '{}');
if (fileArgs.file_path !== '/work/a.txt' || fileArgs.old_string !== 'keep\nold' || fileArgs.new_string !== 'keep\nnew') {
  throw new Error('file change arguments mismatch');
}
const fileResult = fileLive.find((event) => event.type === 'tool/result');
const fileDiff = (fileResult?.data as any)?.meta?.diffs?.[0];
if (fileDiff?.path !== '/work/a.txt' || fileDiff?.oldText !== 'keep\nold' || fileDiff?.newText !== 'keep\nnew') {
  throw new Error('file change diff metadata mismatch');
}
const fileRows = [
  ...fileOutcome.events.slice(0, 2),
  { type: 'user/message', data: { id: 'u2', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'file-change' }] } },
  ...fileLive,
  ...fileOutcome.events.slice(2),
].map((event: any) => ({
  type: event.type,
  data: event.data,
  ...(event.type === 'user/message' || event.type === 'assistant/message' || event.type === 'tool/result'
    ? { surfaceOp: 'append' }
    : {}),
}));
const fileRestore = sessionFormatCatalog.createRestore({
  type: 'session', version: 4, id: 'fake-file-format', createdAt: 1, delegationDepth: 0, isSeeded: false,
}, { recovery: 'strict', validation: 'current' });
for (const [seq, row] of fileRows.entries()) {
  fileRestore.decodeRow(JSON.parse(JSON.stringify(sessionFormatCatalog.encodeCurrentEvent({ ...row, seq, time: seq + 1 }))));
}
console.log('file format: valid events=', fileRows.length);

const addLive: any[] = [];
await runner.turn('session-1', 'file-add', 7, undefined, (event) => addLive.push(event));
const addCall = addLive.find((event) => event.type === 'tool/call');
if ((addCall?.data as any)?.name !== 'write') throw new Error('added file must use the DSH write presenter');
const addArgs = JSON.parse((addCall?.data as any)?.arguments ?? '{}');
if (addArgs.file_path !== '/work/added.txt' || addArgs.content !== 'one\ntwo\nthree') {
  throw new Error('raw add-file content mismatch');
}
const addResult = addLive.find((event) => event.type === 'tool/result');
const addDiff = (addResult?.data as any)?.meta?.diffs?.[0];
if (addDiff?.path !== '/work/added.txt' || addDiff?.oldText !== null || addDiff?.newText !== 'one\ntwo\nthree') {
  throw new Error('raw add-file diff metadata mismatch');
}

const resumedRunner = new CodexRunner(rpc, map, { provider: 'codex', model: 'default-model' });
const resumed = await resumedRunner.resume('session-1');
console.log('resumed:', resumed.threadId);
if (resumed.threadId !== 'thread-1') throw new Error('resume mismatch');
const resumedTurn = await resumedRunner.turn('session-1', 'run pwd again', 8, undefined, () => {});
const resumedAssistant = [...resumedTurn.events].reverse().find((event) => event.type === 'assistant/message');
if ((resumedAssistant?.data.message as any)?.source?.model !== 'fake-model') {
  throw new Error('resumed turn must attribute usage to the thread model');
}
if (!live.some((event) => event.type === 'tool/call')) throw new Error('missing tool/call');
if (!live.some((event) => event.type === 'tool/result')) throw new Error('missing tool/result');
rpc.close();
