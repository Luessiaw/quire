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

function sandboxPolicyFor(mode: string, cwd: string): Record<string, unknown> {
  if (mode === 'read-only') return { type: 'readOnly', networkAccess: false };
  if (mode === 'danger-full-access') return { type: 'dangerFullAccess' };
  return {
    type: 'workspaceWrite',
    writableRoots: [cwd],
    networkAccess: false,
    excludeTmpdirEnvVar: false,
    excludeSlashTmp: false,
  };
}

type ApprovalHandler = (request: { method: string; params: any }) => Promise<'accept' | 'acceptForSession' | 'decline' | 'cancel'>;

export class CodexRunner {
  private readonly live = new Map<string, CodexThread>();
  private readonly currentTurns = new Map<string, { threadId: string; turnId: string }>();
  private readonly projectors = new Map<string, TurnProjector>();
  private readonly sessionModels = new Map<string, string>();
  private readonly approvalHandlers = new Map<string, ApprovalHandler>();
  private approvalHandler: ApprovalHandler | undefined;

  constructor(
    private readonly rpc: JsonRpcClient,
    private readonly map: ThreadMap,
    private readonly options: { provider?: string; model?: string } = {},
  ) {
    rpc.onRequest((message) => { void this.handleRequest(message); });
  }

  onApproval(handler: ApprovalHandler): void {
    this.approvalHandler = handler;
  }

  /** Register the approval handler for one session; returns its disposer. */
  registerApproval(sessionId: string, handler: ApprovalHandler): () => void {
    this.approvalHandlers.set(sessionId, handler);
    return () => {
      if (this.approvalHandlers.get(sessionId) === handler) this.approvalHandlers.delete(sessionId);
    };
  }

  private approvalForThread(threadId: string | undefined): ApprovalHandler | undefined {
    if (!threadId) return undefined;
    for (const [sessionId, binding] of this.map.list()) {
      if (binding.threadId === threadId) return this.approvalHandlers.get(sessionId);
    }
    return undefined;
  }

  private async handleRequest(message: { id: number | string; method: string; params?: any }): Promise<void> {
    if (message.method === 'mcpServer/elicitation/request') {
      console.error(`[quire] declined MCP elicitation from ${message.params?.serverName ?? 'unknown'}`);
      this.rpc.respond(message.id, { action: 'decline', content: null });
      return;
    }
    const permissionRequest = message.method === 'item/permissions/requestApproval';
    if (!permissionRequest
      && message.method !== 'item/commandExecution/requestApproval'
      && message.method !== 'item/fileChange/requestApproval') {
      this.rpc.reject(message.id, -32601, `unsupported request ${message.method}`);
      return;
    }
    const handler = this.approvalForThread(message.params?.threadId) ?? this.approvalHandler;
    if (!handler) {
      this.rpc.respond(message.id, permissionRequest ? { permissions: {}, scope: 'turn' } : { decision: 'decline' });
      return;
    }
    try {
      const decision = await handler({ method: message.method, params: message.params });
      if (permissionRequest) {
        const permissions = decision === 'accept' || decision === 'acceptForSession'
          ? Object.fromEntries(Object.entries(message.params?.permissions ?? {}).filter(([, value]) => value !== null))
          : {};
        this.rpc.respond(message.id, {
          permissions,
          scope: decision === 'acceptForSession' ? 'session' : 'turn',
        });
        return;
      }
      this.rpc.respond(message.id, { decision });
    } catch {
      this.rpc.respond(message.id, permissionRequest
        ? { permissions: {}, scope: 'turn' }
        : { decision: 'decline' });
    }
  }

  flushAssistantText(sessionId: string): DshEvent[] {
    return this.projectors.get(sessionId)?.flushText() ?? [];
  }

  async steer(sessionId: string, text: string): Promise<boolean> {
    const current = this.currentTurns.get(sessionId);
    if (!current) return false;
    await this.rpc.request('turn/steer', {
      threadId: current.threadId,
      expectedTurnId: current.turnId,
      input: [{ type: 'text', text, text_elements: [] }],
    });
    return true;
  }

  async interrupt(sessionId: string): Promise<void> {
    const current = this.currentTurns.get(sessionId);
    if (!current) return;
    try {
      await this.rpc.request('turn/interrupt', { threadId: current.threadId, turnId: current.turnId });
    } catch {
      // Cancellation is best effort; the turn may already have settled.
    }
  }

  async updateSettings(sessionId: string, settings: { sandbox?: string; approvalPolicy?: string }): Promise<void> {
    const binding = this.map.get(sessionId);
    if (!binding) return;
    try {
      await this.rpc.request('thread/settings/update', {
        threadId: binding.threadId,
        approvalsReviewer: 'user',
        ...(settings.approvalPolicy === undefined ? {} : { approvalPolicy: settings.approvalPolicy }),
        ...(settings.sandbox === undefined ? {} : { sandboxPolicy: sandboxPolicyFor(settings.sandbox, binding.cwd) }),
      });
    } catch (error) {
      if (!/no rollout found/i.test(String(error))) throw error;
      const model = this.sessionModels.get(sessionId);
      const thread = await CodexThread.start(this.rpc, binding.cwd, {
        ...(settings.sandbox === undefined ? {} : { sandbox: settings.sandbox }),
        ...(settings.approvalPolicy === undefined ? {} : { approvalPolicy: settings.approvalPolicy }),
        ...(model === undefined ? {} : { model }),
      });
      console.error(`[quire] thread replaced for ${sessionId}: ${binding.threadId} -> ${thread.id}`);
      this.live.set(sessionId, thread);
      this.map.set(sessionId, { threadId: thread.id, cwd: binding.cwd });
    }
  }

  async rateLimits(): Promise<unknown> {
    return this.rpc.request('account/rateLimits/read', { excludeResetCreditDetails: true });
  }

  async models(): Promise<Array<{
    id: string;
    name?: string;
    description?: string;
    reasoning?: { efforts: Array<{ id: string; name: string }>; defaultEffort?: string };
  }>> {
    const result = (await this.rpc.request('model/list', { limit: 100 })) as any;
    const list = Array.isArray(result) ? result : result?.data ?? result?.models ?? [];
    return list
      .filter((item: any) => typeof (item?.model ?? item?.id) === 'string')
      .map((item: any) => {
        const efforts = (item.supportedReasoningEfforts ?? []).map((effort: any) => ({
          id: effort.reasoningEffort,
          name: effort.reasoningEffort.charAt(0).toUpperCase() + effort.reasoningEffort.slice(1),
        }));
        return {
          id: item.model ?? item.id,
          name: item.displayName ?? item.name,
          description: item.description,
          reasoning: efforts.length > 0
            ? { efforts, defaultEffort: item.defaultReasoningEffort ?? efforts[0]?.id }
            : undefined,
        };
      });
  }

  close(): void {
    this.rpc.close();
  }

  async create(sessionId: string, cwd: string, settings: { model?: string; reasoningEffort?: string } = {}): Promise<{ threadId: string }> {
    const thread = await CodexThread.start(this.rpc, cwd, settings);
    this.live.set(sessionId, thread);
    this.sessionModels.set(sessionId, thread.model ?? settings.model ?? this.options.model ?? 'codex');
    this.map.set(sessionId, { threadId: thread.id, cwd });
    return { threadId: thread.id };
  }

  async resume(
    sessionId: string,
    cwd?: string,
    settings: { sandbox?: string; approvalPolicy?: string } = {},
  ): Promise<{ threadId: string; cwd: string }> {
    const binding = this.map.get(sessionId);
    if (!binding) throw new Error(`no thread for session ${sessionId}`);
    const useCwd = cwd ?? binding.cwd;
    let thread: CodexThread;
    try {
      thread = await CodexThread.resume(this.rpc, binding.threadId, useCwd, settings);
    } catch (error) {
      if (!/no rollout found/i.test(String(error))) throw error;
      thread = await CodexThread.start(this.rpc, useCwd, settings);
      console.error(`[quire] resume thread replaced for ${sessionId}: ${binding.threadId} -> ${thread.id}`);
      this.map.set(sessionId, { threadId: thread.id, cwd: useCwd });
    }
    this.live.set(sessionId, thread);
    this.sessionModels.set(sessionId, thread.model ?? this.sessionModels.get(sessionId) ?? this.options.model ?? 'codex');
    return { threadId: thread.id, cwd: useCwd };
  }

  async turn(sessionId: string, text: string, turnNumber = 1, onDelta?: (delta: string, time: number) => void, onEvent?: (event: DshEvent) => void, settings: { model?: string; reasoningEffort?: string } = {}): Promise<TurnOutcome> {
    const binding = this.map.get(sessionId);
    if (!binding) throw new Error(`no thread for session ${sessionId}`);
    let thread = this.live.get(sessionId);
    if (!thread) {
      thread = await CodexThread.resume(this.rpc, binding.threadId, binding.cwd);
      if (thread.model) this.sessionModels.set(sessionId, thread.model);
    }
    this.live.set(sessionId, thread);
    if (settings.model) this.sessionModels.set(sessionId, settings.model);
    const source = {
      provider: this.options.provider ?? 'codex',
      model: this.sessionModels.get(sessionId) ?? thread.model ?? this.options.model ?? 'codex',
    };
    console.error(`[quire] turn model=${source.model}`);
    const projector = new TurnProjector(thread.id, turnNumber, source);
    const events = [...projector.start()];
    this.projectors.set(sessionId, projector);
    const unsubscribe = this.rpc.onNotification((message) => {
      const parsed = projector.ingest(message);
      for (const event of parsed.events) onEvent?.(event);
      if (parsed.delta !== undefined) onDelta?.(parsed.delta, Date.now());
    });
    try {
      let result: any;
      try {
        result = await thread.prompt(
          text,
          (turnId) => this.currentTurns.set(sessionId, { threadId: thread.id, turnId }),
          settings,
        );
      } finally {
        this.currentTurns.delete(sessionId);
        unsubscribe();
      }
      events.push(...projector.finish(result, source));
      return { threadId: thread.id, turnId: result.turnId, status: result.status, text: result.text, events };
    } finally {
      this.projectors.delete(sessionId);
    }
  }
}
