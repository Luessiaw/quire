import type { CodexRunner } from './runner.ts';
import { ThreadMap } from './thread-map.ts';
import { CodexRunner as Runner } from './runner.ts';
import { JsonRpcClient, spawnAppServer } from './rpc.ts';
import { quotaUiScript } from './quota-ui-script.ts';
// @ts-expect-error -- vendored DSH module; the driver deliberately has no package dependency on DSH
import { createScope } from '../../../vendor/dsh/packages/core/scope/lib/index.js';

type AnyRecord = Record<string, any>;

function codexPermissionForPreset(preset: string): { sandbox: string; approvalPolicy: string } | undefined {
  switch (preset) {
    case 'read-only':
      return { sandbox: 'read-only', approvalPolicy: 'on-request' };
    case 'workspace-write':
      return { sandbox: 'workspace-write', approvalPolicy: 'on-request' };
    case 'danger-full-access':
      return { sandbox: 'danger-full-access', approvalPolicy: 'never' };
    default:
      return undefined;
  }
}

function permissionPresetFrom(events: any[]): string | undefined {
  let preset: string | undefined;
  for (const event of events) {
    if (event?.type === 'permission/preset') preset = event.data?.preset;
  }
  return preset;
}

export interface QuirePluginOptions {
  binary?: string;
  codexHome?: string;
  mapFile?: string;
  provider?: string;
  model?: string;
  runnerFactory?: () => Promise<CodexRunner>;
}

class CodexAgent {
  readonly id: string;
  readonly session: any;
  readonly options: AnyRecord;
  readonly scope?: any;
  readonly ctx: any;
  status: 'idle' | 'running' = 'idle';
  readonly inbox = { nextTurn: [] as any[], nextStep: [] as any[] };

  private readonly queue: any[] = [];
  private turnNumber = 0;
  private streamRevision = 0;
  private streamSegment = 0;
  private activeStream: { attemptId: string; turn: number; step: number; chunkIndex: number } | undefined;
  private currentTurn = 0;
  private currentStep = 1;
  private turnActive = false;
  private settingsUpdate: Promise<void> = Promise.resolve();
  private idleWaiters: Array<() => void> = [];
  private started = false;
  private selection: { model?: string; reasoningEffort?: string } | undefined;

  constructor(
    id: string,
    session: any,
    private readonly runner: CodexRunner,
    ownerCtx: any,
    options: AnyRecord,
  ) {
    this.id = id;
    this.session = session;
    // A resumed DSH log may already contain recovered/historical turns. The
    // next live turn must continue after them; otherwise the append-only log
    // becomes invalid ("turn/start does not open the expected turn").
    try {
      const existing = session.snapshotEvents ? session.snapshotEvents(0) : [];
      this.turnNumber = existing.reduce((max: number, event: any) =>
        typeof event?.data?.turn === 'number' ? Math.max(max, event.data.turn) : max, 0);
    } catch {
      this.turnNumber = 0;
    }
    if (typeof ownerCtx?.plugin === 'function') {
      this.scope = createScope(ownerCtx, this);
      this.ctx = this.scope.ctx;
    } else {
      this.ctx = ownerCtx;
    }
    this.options = options;
    this.ctx.on?.('session/event', (session: any, event: any) => {
      if (session !== this.session) return;
      if (event.type === 'model/selection') {
        this.selection = { model: event.data.model, reasoningEffort: event.data.reasoningEffort };
        console.error(`[quire] model selection provider=${event.data?.provider ?? '-'} model=${event.data?.model ?? '-'} effort=${event.data?.reasoningEffort ?? '-'}`);
        return;
      }
      if (event.type === 'permission/preset') {
        const permission = codexPermissionForPreset(event.data?.preset);
        console.error(`[quire] permission preset=${event.data?.preset} mapped=${permission ? `${permission.sandbox}/${permission.approvalPolicy}` : 'none'}`);
        if (permission) {
          this.settingsUpdate = this.settingsUpdate
            .then(() => this.runner.updateSettings?.(this.id, permission))
            .then(() => console.error(`[quire] permission applied preset=${event.data?.preset}`))
            .catch((error: unknown) => console.error(`[quire] permission update failed preset=${event.data?.preset}: ${String(error)}`));
        }
      }
    });
    const approvalHandler = async ({ method, params }: { method: string; params: any }) => {
      const approval = this.ctx.get?.('approval');
      if (!approval) {
        console.error(`[quire] approval service unavailable session=${this.id} method=${method}`);
        return 'decline' as const;
      }
      const toolName = method === 'item/fileChange/requestApproval'
        ? 'codex.fileChange'
        : method === 'item/permissions/requestApproval'
          ? 'codex.permissions'
          : 'bash';
      console.error(`[quire] approval request session=${this.id} method=${method}`);
      try {
        const outcome = await approval.request({
          agent: this,
          toolName,
          reason: params?.reason ?? (method === 'item/permissions/requestApproval' ? 'Codex 请求沙箱升级权限' : undefined),
        });
        console.error(`[quire] approval outcome session=${this.id} method=${method} outcome=${outcome}`);
        return outcome === 'allowed-once' ? 'accept' as const : outcome === 'cancelled' ? 'cancel' as const : 'decline' as const;
      } catch (error) {
        console.error(`[quire] approval request failed session=${this.id} method=${method}: ${String(error)}`);
        throw error;
      }
    };
    if (typeof runner.registerApproval === 'function') {
      if (typeof this.ctx.effect === 'function') {
        this.ctx.effect(() => runner.registerApproval(this.id, approvalHandler), 'quire-driver.approval');
      } else {
        runner.registerApproval(this.id, approvalHandler);
      }
    } else {
      runner.onApproval?.(approvalHandler);
    }
  }

  followup(message: any): void {
    this.send(message, 'next-turn', true);
  }

  steer(message: any): void {
    if (this.status === 'running' && this.turnActive) {
      const text = this.messageText(message);
      void (async () => {
        try {
          for (const event of this.runner.flushAssistantText?.(this.id) ?? []) {
            this.handleTurnEvent(event);
          }
          const accepted = await this.runner.steer?.(this.id, text);
          if (accepted) {
            this.endStream();
            this.inbox.nextStep.push(message);
            this.session.append('user/message', message, { surfaceOp: 'append' });
            console.error(`[quire] steered session ${this.id}`);
            return;
          }
        } catch (error) {
          console.error(`[quire] steer failed: ${String(error)}`);
        }
        this.queue.push(message);
        void (async () => {
          await this.whenIdle();
          if (this.queue.length > 0) void this.run();
        })();
      })();
      return;
    }
    this.send(message, 'next-turn', true);
  }

  inject(message: any): void {
    this.send(message, 'next-turn', false);
  }

  send(message: any, target: 'next-turn' | 'next-step', wakeup: boolean): void {
    if (target === 'next-step' && this.status === 'running') {
      this.inbox.nextStep.push(message);
      return;
    }
    if (this.status === 'running' && target === 'next-turn') {
      console.error(`[quire] queued followup for ${this.id}`);
    }
    this.inbox.nextTurn.push(message);
    this.queue.push(message);
    if (wakeup) void this.run();
  }

  cancel(): void {
    if (this.status === 'running') console.error(`[quire] cancel requested for ${this.id}`);
    void this.runner.interrupt(this.id);
    this.queue.length = 0;
    this.inbox.nextTurn.length = 0;
    this.inbox.nextStep.length = 0;
  }

  async whenIdle(): Promise<void> {
    if (this.status === 'idle') return;
    await new Promise<void>((resolve) => this.idleWaiters.push(resolve));
  }

  runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> {
    return task(new AbortController().signal);
  }

  private messageText(message: any): string {
    return Array.isArray(message.content)
      ? message.content.filter((block: any) => block.type === 'text').map((block: any) => block.text).join('')
      : String(message);
  }

  private appendEvent(event: { type: string; data: any }): number | undefined {
    const stored = event.type === 'assistant/message' || event.type === 'tool/result'
      ? this.session.append(event.type, event.data, { surfaceOp: 'append' })
      : this.session.append(event.type, event.data);
    if (typeof stored?.seq === 'number') return stored.seq;
    if (event.type === 'assistant/message' && typeof (this.session as any).seq === 'number') {
      return (this.session as any).seq - 1;
    }
    return undefined;
  }

  private startStream(): void {
    if (this.activeStream) return;
    const attemptId = `attempt_${this.currentTurn}_${++this.streamSegment}`;
    this.activeStream = {
      attemptId,
      turn: this.currentTurn,
      step: this.currentStep,
      chunkIndex: 0,
    };
    this.ctx.emit('agent/assistant-stream', {
      agent: this,
      frame: {
        type: 'start',
        attemptId,
        revision: ++this.streamRevision,
        turn: this.currentTurn,
        step: this.currentStep,
      },
    });
  }

  private emitDelta(delta: string, time: number): void {
    this.startStream();
    const stream = this.activeStream!;
    this.ctx.emit('agent/assistant-stream', {
      agent: this,
      frame: {
        type: 'chunk', attemptId: stream.attemptId, revision: ++this.streamRevision, index: stream.chunkIndex++, time,
        chunk: { type: 'text-delta', index: 0, text: delta },
      },
    });
  }

  private endStream(seq?: number): void {
    const stream = this.activeStream;
    if (!stream) return;
    this.ctx.emit('agent/assistant-stream', {
      agent: this,
      frame: {
        type: 'end', attemptId: stream.attemptId, revision: ++this.streamRevision, index: stream.chunkIndex,
        outcome: seq === undefined
          ? { kind: 'abandoned' }
          : { kind: 'committed', eventType: 'assistant/message', seq },
      },
    });
    this.activeStream = undefined;
  }

  private handleTurnEvent(event: { type: string; data: any }): void {
    const seq = this.appendEvent(event);
    if (event.type === 'step/start' && typeof event.data?.step === 'number') {
      this.currentStep = event.data.step;
    }
    if (event.type === 'assistant/message') this.endStream(seq);
  }

  private async run(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.status = 'running';
    this.ctx.emit?.('agent/status', { agent: this, status: 'running' });
    try {
      while (this.queue.length > 0) {
        const message = this.queue.shift()!;
        const text = this.messageText(message);
        const turn = ++this.turnNumber;
        this.session.append('user/message', message, { surfaceOp: 'append' });
        this.session.append('turn/start', { turn });
        this.session.append('step/start', { turn, step: 1 });
        this.currentTurn = turn;
        this.currentStep = 1;
        await this.settingsUpdate;
        this.turnActive = true;
        let outcome: any;
        try {
          outcome = await this.runner.turn(
            this.id,
            text,
            turn,
            (delta, time) => this.emitDelta(delta, time),
            (event) => this.handleTurnEvent(event),
            this.selection,
          );
        } finally {
          this.turnActive = false;
        }
        for (const event of outcome.events) {
          if (event.type === 'turn/start' || event.type === 'step/start') continue;
          this.handleTurnEvent(event);
        }
        this.endStream();
      }
    } finally {
      this.status = 'idle';
      this.started = false;
      this.ctx.emit?.('agent/status', { agent: this, status: 'idle' });
      for (const resolve of this.idleWaiters.splice(0)) resolve();
    }
  }
}

export class QuireFactory {
  private runnerPromise: Promise<CodexRunner> | undefined;
  private activeRunner: CodexRunner | undefined;

  constructor(
    private readonly options: QuirePluginOptions = {},
    private readonly ctx?: any,
  ) {}

  private async runner(): Promise<CodexRunner> {
    if (this.options.runnerFactory) return this.options.runnerFactory();
    this.runnerPromise ??= (async () => {
      const binary = this.options.binary ?? process.env.CODEX_BIN ?? 'codex';
      const home = this.options.codexHome ?? process.env.CODEX_HOME ?? `${process.env.HOME}/.codex`;
      const child = spawnAppServer(binary, home);
      const rpc = new JsonRpcClient(child, 120_000);
      const initialized = (await rpc.request('initialize', {
        clientInfo: { name: 'quire', title: 'Quire', version: '0.0.0' },
        capabilities: { experimentalApi: true },
      })) as AnyRecord;
      if (typeof initialized.userAgent !== 'string') throw new Error('codex initialize failed');
      rpc.notify('initialized');
      const map = new ThreadMap(this.options.mapFile ?? `${home}/threads.json`);
      return new Runner(rpc, map, { provider: this.options.provider, model: this.options.model });
    })();
    const runner = await this.runnerPromise;
    this.activeRunner = runner;
    return runner;
  }

  async rateLimits(): Promise<unknown> {
    return (await this.runner()).rateLimits();
  }

  async models(): Promise<Array<{ id: string; name?: string; description?: string; reasoning?: { efforts: Array<{ id: string; name: string }>; defaultEffort?: string } }>> {
    return (await this.runner()).models();
  }

  close(): void {
    this.activeRunner?.close();
  }

  async createAgent(ownerCtx: any, options: AnyRecord): Promise<{ agent: CodexAgent; dispose(): Promise<void> }> {
    const cwd = options.meta?.cwd ?? process.cwd();
    const session = this.ctx.sessions.prepare(options.sessionId, { meta: { cwd } });
    let handle: any;
    let agent: CodexAgent | undefined;
    let detachSession: (() => void) | undefined;
    let detachAgent: (() => void) | undefined;
    try {
      const persistence = this.ctx.get?.('sessionPersistence');
      if (persistence) {
        handle = await persistence.create(session.header, {
          inheritedEventCount: session.inheritedEventCount,
        });
        const seed = session.snapshotEvents(0);
        if (seed.length > 0) await handle.append(seed);
      }
      const runner = await this.runner();
      console.error(`[quire] initial model=${options.agentOptions?.model ?? '-'} effort=${options.agentOptions?.reasoningEffort ?? '-'}`);
      await runner.create(options.sessionId, cwd, {
        model: options.agentOptions?.model,
        reasoningEffort: options.agentOptions?.reasoningEffort,
      });
      agent = new CodexAgent(options.sessionId, session, runner, this.ctx ?? ownerCtx, options.agentOptions ?? {});
      detachSession = agent.ctx.sessions.enter(session);
      detachAgent = this.ctx.agents?.enter?.(agent, options.parentAgent);
      agent.ctx.sessions.announce(session);
      await this.ctx.agents?.announce?.(agent, 'startup');
      const current = agent;
      const dispose = async () => {
        current.cancel();
        await current.whenIdle();
        await current.scope?.dispose?.();
        await handle?.close();
        detachAgent?.();
        detachSession?.();
      };
      return { agent: current, dispose };
    } catch (error) {
      if (agent) {
        agent.cancel();
        await agent.whenIdle();
        await agent.scope?.dispose?.();
      }
      await handle?.close().catch(() => {});
      detachAgent?.();
      detachSession?.();
      throw error;
    }
  }

  async resume(ownerCtx: any, options: AnyRecord): Promise<{ agent: CodexAgent; dispose(): Promise<void> }> {
    const sessionId = options.resumeSessionId ?? options.sessionId;
    if (!sessionId) throw new Error('resume requires resumeSessionId');
    let handle: any;
    let session: any;
    let agent: CodexAgent | undefined;
    let detachSession: (() => void) | undefined;
    let detachAgent: (() => void) | undefined;
    let entered = false;
    try {
      session = this.ctx.sessions.get(sessionId);
      if (!session) {
        const persistence = this.ctx.get?.('sessionPersistence');
        if (!persistence) throw new Error('session persistence not configured');
        handle = await persistence.open(sessionId, 'write');
        const cold = await handle.read(0, undefined);
        session = this.ctx.sessions.prepare(sessionId, {
          seed: cold.events,
          meta: structuredClone(handle.header),
          inheritedEventCount: handle.inheritedEventCount,
          eventState: cold.eventState,
        });
        // The seeded Session constructor appends its end-seed marker at the
        // next seq. It is not emitted as a live event, so write it through the
        // handle before the first turn can append at a later seq.
        const seedMarker = session.snapshotEvents(cold.events.length);
        if (seedMarker.length > 0) {
          await handle.append(seedMarker);
          await handle.flush();
        }
      } else {
        // A live session can be opened by the session list before the Quire
        // agent exists. That session has no write handle, so live messages
        // would only exist in memory. Attach one for this resume lifetime.
        const persistence = this.ctx.get?.('sessionPersistence');
        if (persistence) {
          try {
            handle = await persistence.open(sessionId, 'write');
          } catch (error) {
            const name = (error as any)?.name;
            if (name === 'SessionAlreadyOwnedError') {
              // Another agent already owns the writer; do not close its handle.
            } else if (name === 'SessionPersistenceNotFoundError') {
              handle = await persistence.create(session.header, {
                inheritedEventCount: session.inheritedEventCount,
              });
              const seed = session.snapshotEvents ? session.snapshotEvents(0) : [];
              if (seed.length > 0) await handle.append(seed);
              await handle.flush();
            } else {
              throw error;
            }
            if (handle) {
              const stored = await handle.read(0, undefined);
              const current = session.snapshotEvents ? session.snapshotEvents(0) : [];
              if (current.length > stored.events.length) {
                await handle.append(session.snapshotEvents(stored.events.length));
                await handle.flush();
              }
            }
          }
        }
      }
      const events = session.snapshotEvents ? session.snapshotEvents(0) : [];
      const preset = permissionPresetFrom(events) ?? 'workspace-write';
      const permission = codexPermissionForPreset(preset);
      const runner = await this.runner();
      const resumed = await runner.resume(sessionId, undefined, permission);
      console.error(`[quire] resumed session ${sessionId} thread=${resumed.threadId} preset=${preset}`);
      agent = new CodexAgent(sessionId, session, runner, this.ctx ?? ownerCtx, options.agentOptions ?? {});
      if (!this.ctx.sessions.get(sessionId)) {
        detachSession = agent.ctx.sessions.enter(session);
        entered = true;
      }
      detachAgent = this.ctx.agents?.enter?.(agent, options.parentAgent);
      if (entered) agent.ctx.sessions.announce(session);
      await this.ctx.agents?.announce?.(agent, 'resume');
      const current = agent;
      return {
        agent: current,
        dispose: async () => {
          current.cancel();
          await current.whenIdle();
          await current.scope?.dispose?.();
          await handle?.close();
          detachAgent?.();
          detachSession?.();
        },
      };
    } catch (error) {
      if (agent) {
        agent.cancel();
        await agent.whenIdle();
        await agent.scope?.dispose?.();
      }
      await handle?.close().catch(() => {});
      detachAgent?.();
      detachSession?.();
      throw error;
    }
  }
}

export const inject = ['agents', 'sessions', 'llm'];

export function apply(ctx: any, options: QuirePluginOptions = {}): void {
  const factory = new QuireFactory(options, ctx);
  ctx.effect(() => ctx.agents.setFactory(factory), 'quire-driver.setFactory()');
  ctx.effect(() => () => factory.close(), 'quire-driver.codexProcess()');
  ctx.inject?.(['webServer'], (scope: any) => {
    const web = scope.webServer;
    scope.effect(() => web.register({
      kind: 'exact',
      path: '/quire/quota',
      handler: async (_req: any, res: any) => {
        try {
          const limits = await factory.rateLimits();
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(limits));
        } catch (error) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: String(error) }));
        }
      },
    }), 'quire-driver.quotaRoute()');
    scope.effect(() => web.register({
      kind: 'exact',
      path: '/quire/quota-ui.js',
      handler: async (_req: any, res: any) => {
        res.setHeader('content-type', 'application/javascript; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
        res.end(quotaUiScript);
      },
    }), 'quire-driver.quotaUiRoute()');
    scope.on('webserver/index-inject', (table: any[]) => {
      table.push({
        kind: 'html',
        placement: 'body',
        html: '<script src="/quire/quota-ui.js"></script>',
      });
    });
  });

  ctx.inject?.(['webServer', 'sessionController'], (healthScope: any) => {
    healthScope.effect(() => healthScope.webServer.register({
      kind: 'exact',
      path: '/healthz',
      handler: async (_req: any, res: any) => {
        try {
          const listed = await healthScope.sessionController.list({});
          const running = listed.items.filter((item: any) => item.running).length;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.setHeader('cache-control', 'no-store');
          res.end(JSON.stringify({ ok: true, service: 'quire', active: running > 0, running, queued: 0 }));
        } catch (error) {
          res.statusCode = 503;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, service: 'quire', error: String(error) }));
        }
      },
    }), 'quire-driver.healthRoute()');
  });

  ctx.inject?.(['sessionController', 'workspaceRegistry', 'sessionQuery', 'sessionProjectionCache'], (scope: any) => {
    const controller = new AbortController();
    scope.effect(() => () => controller.abort());
    void (async () => {
      try {
        if (process.env.QUIRE_UNARCHIVE_ALL === '1') {
          const archived = [...scope.workspaceRegistry.archivedSessionIds];
          for (const sessionId of archived) {
            await scope.workspaceRegistry.unarchiveSession(sessionId);
          }
          console.error(`[quire] unarchived sessions count=${archived.length} ids=${archived.join(',')}`);
        }
        const before = await scope.sessionController.list({}, controller.signal);
        const blanks = before.items.filter((item: any) => item.blank);
        for (const item of blanks) {
          try {
            const loaded = await scope.sessionQuery.readSession(item.sessionId);
            const counts: Record<string, number> = {};
            for (const event of loaded.events) {
              counts[event.type] = (counts[event.type] ?? 0) + 1;
            }
            console.error(`[quire] blank session ${item.sessionId} events=${loaded.events.length} types=${JSON.stringify(counts)}`);
            if (loaded.events.some((event: any) => event.type === 'turn/start'
              || event.type === 'user/message' || event.type === 'assistant/message')) {
              const table = (scope.sessionProjectionCache as any).table;
              if (table === undefined) throw new Error('projection cache table unavailable');
              await table.delete(item.sessionId);
              console.error(`[quire] cleared stale blank projection cache ${item.sessionId}`);
            }
            scope.sessionProjectionCache.coldSnapshot(loaded.session, loaded.inheritedEventCount, loaded.events);
          } catch (error) {
            console.error(`[quire] recompute blank session failed ${item.sessionId}: ${String(error)}`);
          }
        }
        if (blanks.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          console.error(`[quire] recomputed blank sessions count=${blanks.length} ids=${blanks.map((item: any) => item.sessionId).join(',')}`);
        }
        const listed = await scope.sessionController.list({}, controller.signal);
        const sessions = listed.items.slice(0, 20).map((item: any) => `${item.sessionId}:blank=${item.blank}:format=${item.formatStatus ?? '-'}:running=${item.running}:cwd=${item.cwd ?? '-'}`);
        console.error(`[quire] host session list count=${listed.items.length} ${sessions.join(' | ')}`);
        const workspaces = scope.workspaceRegistry.list();
        console.error(`[quire] host workspaces count=${workspaces.length} ${workspaces.map((ws: any) => `${ws.title}@${ws.path}=[${ws.sessionIds.join(',')}]`).join(' | ')}`);
        const archived = scope.workspaceRegistry.archivedSessionIds ?? [];
        const pinned = scope.workspaceRegistry.pinnedSessionIds ?? [];
        console.error(`[quire] host workspace archive count=${archived.length} ids=${archived.join(',')}`);
        console.error(`[quire] host workspace pin count=${pinned.length} ids=${pinned.join(',')}`);
      } catch (error) {
        console.error(`[quire] host session list diagnostic failed: ${String(error)}`);
      }
    })();
  });

  ctx.effect(() => ctx.llm.registerAdapter(['codex'], {
    providerInfo: (provider: string) => ({ id: provider, name: 'Codex' }),
    providerRetryPolicy: () => undefined,
    imageRequestPricing: () => undefined,
    imageRequestTarget: () => ({ width: 0, height: 0, maxBytes: 0 }),
    async listModels() {
      const models = await factory.models();
      return models.map((model) => ({
        provider: 'codex', id: model.id, name: model.name ?? model.id,
        ...(model.reasoning ? { reasoning: model.reasoning } : {}),
      }));
    },
    async resolveModel(provider: string, model: string) {
      const models = await factory.models();
      const found = models.find((entry) => entry.id === model);
      return {
        provider, id: model, name: found?.name ?? model,
        ...(found?.reasoning ? { reasoning: found.reasoning } : {}),
      };
    },
    async prepareCall(provider: string, model: string) {
      return {
        model: { provider, id: model, name: model },
        stream: () => { throw new Error('codex models are served by the quire-driver agent factory'); },
      };
    },
    stream() {
      throw new Error('codex models are served by the quire-driver agent factory');
    },
  }), 'quire-driver.codexModels()');
}
