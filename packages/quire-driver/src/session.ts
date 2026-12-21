import type { JsonRpcClient, RpcNotification } from './rpc.ts';

export interface TurnResult {
  turnId: string;
  status: string;
  text: string;
  error?: string;
}

export class CodexThread {
  private readonly deltas = new Map<string, string[]>();
  private readonly waiters = new Map<string, (result: TurnResult) => void>();

  constructor(
    private readonly rpc: JsonRpcClient,
    readonly id: string,
    readonly cwd: string,
    readonly model?: string,
  ) {
    rpc.onNotification((message) => {
      this.consume(message);
      if (message.method === 'thread/settings/updated' && (message.params as any)?.threadId === this.id) {
        const settings = (message.params as any)?.threadSettings ?? {};
        console.error(`[quire] thread settings updated thread=${this.id} model=${settings.model ?? '-'} effort=${settings.effort ?? '-'} summary=${settings.summary ?? '-'} sandbox=${settings.sandboxPolicy?.type ?? '-'} approval=${settings.approvalPolicy ?? '-'} reviewer=${settings.approvalsReviewer ?? '-'}`);
      }
    });
  }

  static async start(
    rpc: JsonRpcClient,
    cwd: string,
    settings: { model?: string; reasoningEffort?: string; sandbox?: string; approvalPolicy?: string } = {},
  ): Promise<CodexThread> {
    const started = (await rpc.request('thread/start', {
      cwd,
      approvalPolicy: settings.approvalPolicy ?? 'on-request',
      sandbox: settings.sandbox ?? 'workspace-write',
      approvalsReviewer: 'user',
      ...(settings.model ? { model: settings.model } : {}),
      ...(settings.reasoningEffort ? { config: { model_reasoning_effort: settings.reasoningEffort } } : {}),
    })) as { thread: { id: string }; model?: string };
    return new CodexThread(rpc, started.thread.id, cwd, started.model);
  }

  static async resume(
    rpc: JsonRpcClient,
    threadId: string,
    cwd: string,
    settings: { sandbox?: string; approvalPolicy?: string } = {},
  ): Promise<CodexThread> {
    const resumed = await rpc.request('thread/resume', {
      threadId,
      approvalsReviewer: 'user',
      ...(settings.sandbox === undefined ? {} : { sandbox: settings.sandbox }),
      ...(settings.approvalPolicy === undefined ? {} : { approvalPolicy: settings.approvalPolicy }),
    }) as { thread?: { id: string }; model?: string };
    return new CodexThread(rpc, threadId, cwd, resumed.model);
  }

  async prompt(
    text: string,
    onStarted?: (turnId: string) => void,
    settings: { model?: string; reasoningEffort?: string } = {},
  ): Promise<TurnResult> {
    if (settings.model || settings.reasoningEffort) {
      console.error(`[quire] turn settings thread=${this.id} model=${settings.model ?? '-'} effort=${settings.reasoningEffort ?? '-'}`);
    }
    const started = (await this.rpc.request('turn/start', {
      threadId: this.id,
      cwd: this.cwd,
      input: [{ type: 'text', text, text_elements: [] }],
      ...(settings.model ? { model: settings.model } : {}),
      ...(settings.reasoningEffort ? { effort: settings.reasoningEffort } : {}),
      summary: 'auto',
    })) as { turn: { id: string } };
    const turnId = started.turn.id;
    console.error('[turn] started', turnId);
    onStarted?.(turnId);
    this.deltas.set(turnId, []);
    return new Promise<TurnResult>((resolve) => {
      this.waiters.set(turnId, resolve);
    });
  }

  private consume(message: RpcNotification): void {
    const params = message.params as any;
    if (params?.threadId !== this.id) return;
    if (message.method === 'item/agentMessage/delta') {
      const chunks = this.deltas.get(params.turnId) ?? [];
      chunks.push(params.delta);
      this.deltas.set(params.turnId, chunks);
      return;
    }
    if (message.method === 'turn/completed') {
      const waiter = this.waiters.get(params.turn.id);
      if (!waiter) return;
      this.waiters.delete(params.turn.id);
      waiter({
        turnId: params.turn.id,
        status: params.turn.status,
        text: (this.deltas.get(params.turn.id) ?? []).join(''),
        error: params.turn.error?.message,
      });
    }
  }
}
