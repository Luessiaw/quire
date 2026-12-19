import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

export type RpcNotification = { method: string; params?: unknown };
export type RpcServerRequest = RpcNotification & { id: number | string };

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export class JsonRpcClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly rl;
  private readonly notifications: Array<(message: RpcNotification) => void> = [];
  private readonly requests: Array<(message: RpcServerRequest) => void> = [];
  private closed = false;

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly timeoutMs = 30_000,
  ) {
    this.rl = createInterface({ input: child.stdout });
    this.rl.on('line', (line) => this.consume(line));
    child.stderr?.on('data', (data: Buffer) => {
      process.stderr.write(`[codex] ${data.toString()}`);
    });
    child.on('exit', (code, signal) => this.fail(new Error(`codex exited: ${signal ?? code}`)));
    child.on('error', (error) => this.fail(error));
  }

  onNotification(listener: (message: RpcNotification) => void): () => void {
    this.notifications.push(listener);
    return () => {
      const index = this.notifications.indexOf(listener);
      if (index !== -1) this.notifications.splice(index, 1);
    };
  }

  onRequest(listener: (message: RpcServerRequest) => void): void {
    this.requests.push(listener);
  }

  request<T = unknown>(method: string, params?: unknown): Promise<T> {
    if (this.closed) return Promise.reject(new Error('rpc closed'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`rpc timeout: ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      this.write({ jsonrpc: '2.0', id, method, params });
    });
  }

  respond(id: number | string, result: unknown): void {
    this.write({ jsonrpc: '2.0', id, result });
  }

  reject(id: number | string, code: number, message: string): void {
    this.write({ jsonrpc: '2.0', id, error: { code, message } });
  }

  notify(method: string, params?: unknown): void {
    this.write({ jsonrpc: '2.0', method, params });
  }

  close(): void {
    this.fail(new Error('rpc closed'));
    this.child.kill('SIGTERM');
  }

  private write(message: unknown): void {
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private consume(line: string): void {
    let value: any;
    try {
      value = JSON.parse(line);
    } catch {
      return;
    }
    if (value.id !== undefined && value.method !== undefined) {
      for (const listener of this.requests) listener(value as RpcServerRequest);
      return;
    }
    if (value.id !== undefined) {
      const pending = this.pending.get(value.id);
      if (!pending) return;
      this.pending.delete(value.id);
      clearTimeout(pending.timer);
      if (value.error) pending.reject(new Error(value.error.message ?? 'rpc error'));
      else pending.resolve(value.result);
      return;
    }
    if (value.method !== undefined) {
      for (const listener of this.notifications) listener(value as RpcNotification);
    }
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }
}

export function spawnAppServer(binary: string, codexHome: string): ChildProcessWithoutNullStreams {
  return spawn(binary, ['app-server', '--listen', 'stdio://'], {
    env: { ...process.env, CODEX_HOME: codexHome },
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
  }) as ChildProcessWithoutNullStreams;
}
