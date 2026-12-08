import type { DshEvent } from './dsh-events.ts';
import { TurnProjector } from './dsh-events.ts';
import type { JsonRpcClient } from './rpc.ts';
import { CodexThread } from './session.ts';
import type { ThreadMap } from './thread-map.ts';

export interface TurnOutcome {
  threadId: string;
  turnId: string;
  status: string;
  text: string;
  events: DshEvent[];
}

export class CodexRunner {
  private readonly live = new Map<string, CodexThread>();

  constructor(
    private readonly rpc: JsonRpcClient,
    private readonly map: ThreadMap,
    private readonly options: { provider?: string; model?: string } = {},
  ) {}

  close(): void {
    this.rpc.close();
  }

  async create(sessionId: string, cwd: string): Promise<{ threadId: string }> {
    const thread = await CodexThread.start(this.rpc, cwd);
    this.live.set(sessionId, thread);
    this.map.set(sessionId, { threadId: thread.id, cwd });
    return { threadId: thread.id };
  }

  async resume(sessionId: string, cwd?: string): Promise<{ threadId: string; cwd: string }> {
    const binding = this.map.get(sessionId);
    if (!binding) throw new Error(`no thread for session ${sessionId}`);
    const useCwd = cwd ?? binding.cwd;
    const thread = await CodexThread.resume(this.rpc, binding.threadId, useCwd);
    this.live.set(sessionId, thread);
    return { threadId: binding.threadId, cwd: useCwd };
  }

  async turn(sessionId: string, text: string, turnNumber = 1, onDelta?: (delta: string, time: number) => void): Promise<TurnOutcome> {
    const binding = this.map.get(sessionId);
    if (!binding) throw new Error(`no thread for session ${sessionId}`);
    const thread = this.live.get(sessionId)
      ?? await CodexThread.resume(this.rpc, binding.threadId, binding.cwd);
    this.live.set(sessionId, thread);
    const projector = new TurnProjector(thread.id, turnNumber, this.options);
    const events = [...projector.start()];
    this.rpc.onNotification((message) => {
      const delta = projector.ingest(message);
      if (delta !== undefined) onDelta?.(delta, Date.now());
    });
    const result = await thread.prompt(text);
    events.push(...projector.finish(result, this.options));
    return { threadId: thread.id, turnId: result.turnId, status: result.status, text: result.text, events };
  }
}
