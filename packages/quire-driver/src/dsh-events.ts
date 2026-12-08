import type { RpcNotification } from './rpc.ts';
import type { TurnResult } from './session.ts';

type AssistantStreamRecord = {
  type: 'text-chunks';
  time0: number;
  index: number;
  dt: number[];
  texts: string[];
};

export interface DshEvent {
  type: string;
  data: Record<string, unknown>;
}

export interface ProjectorOptions {
  provider?: string;
  model?: string;
  step?: number;
}

let nextMessage = 1;

export class TurnProjector {
  private readonly turn: number;
  private readonly step: number;
  private readonly deltas: string[] = [];
  private readonly tools = new Map<string, { command?: string; cwd?: string; output: string; started: boolean }>();
  private readonly times: number[] = [];

  constructor(
    private readonly threadId: string,
    turn: number,
    private readonly options: ProjectorOptions = {},
  ) {
    this.turn = turn;
    this.step = options.step ?? 1;
  }

  start(): DshEvent[] {
    return [
      { type: 'turn/start', data: { turn: this.turn } },
      { type: 'step/start', data: { turn: this.turn, step: this.step } },
    ];
  }

  ingest(notification: RpcNotification): { delta?: string; events: DshEvent[] } {
    const params = notification.params as any;
    if (params?.threadId !== this.threadId) return { events: [] };
    if (notification.method === 'item/agentMessage/delta') {
      if (typeof params.delta !== 'string' || params.delta.length === 0) return { events: [] };
      this.deltas.push(params.delta);
      this.times.push(Date.now());
      return { delta: params.delta, events: [] };
    }
    if (notification.method === 'item/started' && params.item?.type === 'commandExecution') {
      const item = params.item;
      this.tools.set(item.id, { command: item.command, cwd: item.cwd, output: '', started: true });
      return {
        events: [{
          type: 'tool/call',
          data: {
            turn: this.turn, step: this.step, callId: item.id, name: 'codex.command',
            arguments: JSON.stringify({ command: item.command, cwd: item.cwd }),
          },
        }],
      };
    }
    if (notification.method === 'item/commandExecution/outputDelta') {
      const tool = this.tools.get(params.itemId);
      if (tool && typeof params.delta === 'string') tool.output += params.delta;
      return { events: [] };
    }
    if (notification.method === 'item/completed' && params.item?.type === 'commandExecution') {
      const item = params.item;
      const tool = this.tools.get(item.id) ?? { output: '', started: true };
      const output = tool.output || item.aggregatedOutput || '';
      const exitCode = typeof item.exitCode === 'number' ? item.exitCode : undefined;
      const message = {
        id: `msg_codex_tool_${item.id}`,
        role: 'tool' as const,
        content: output ? [{ type: 'text' as const, text: output }] : [],
        source: { kind: 'tool' as const, callId: item.id },
        toolCallId: item.id,
        ...(exitCode !== undefined && exitCode !== 0 ? { isError: true } : {}),
      };
      return {
        events: [{
          type: 'tool/result',
          data: {
            turn: this.turn, step: this.step, message,
            ...(exitCode !== undefined && exitCode !== 0
              ? { error: { name: 'CodexCommand', code: `EXIT_${exitCode}`, reason: `exit ${exitCode}` } }
              : {}),
          },
        }],
      };
    }
    return { events: [] };
  }

  finish(result: TurnResult, options: { model?: string; provider?: string } = {}): DshEvent[] {
    const provider = options.provider ?? this.options.provider ?? 'codex';
    const model = options.model ?? this.options.model ?? 'codex';
    const text = this.deltas.join('') || result.text;
    const stream: AssistantStreamRecord[] = text
      ? [{
        type: 'text-chunks',
        time0: this.times[0] ?? Date.now(),
        index: 0,
        dt: this.times.slice(1).map((time, index) => Math.max(0, time - this.times[index]!)),
        texts: this.deltas.length > 0 ? this.deltas : [text],
      }]
      : [];
    const message = {
      id: `msg_codex_${Date.now()}_${nextMessage++}`,
      role: 'assistant' as const,
      content: text ? [{ type: 'text' as const, text }] : [],
      source: { kind: 'model' as const, provider, model },
    };
    const events: DshEvent[] = [
      {
        type: 'assistant/message',
        data: {
          turn: this.turn,
          step: this.step,
          message,
          stream,
          ...(result.status === 'completed' ? {} : { interrupted: true as const }),
        },
      },
      { type: 'step/end', data: { turn: this.turn, step: this.step } },
    ];
    if (result.status === 'completed') {
      events.push({ type: 'turn/end', data: { turn: this.turn, reason: { kind: 'completed' } } });
    } else {
      events.push({
        type: 'turn/end',
        data: {
          turn: this.turn,
          reason: {
            kind: 'error',
            error: { message: result.error ?? result.status, code: 'UNKNOWN' },
          },
        },
      });
    }
    return events;
  }
}
