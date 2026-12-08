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

  ingest(notification: RpcNotification): string | undefined {
    const params = notification.params as any;
    if (params?.threadId !== this.threadId) return undefined;
    if (notification.method !== 'item/agentMessage/delta') return undefined;
    if (typeof params.delta !== 'string' || params.delta.length === 0) return undefined;
    this.deltas.push(params.delta);
    this.times.push(Date.now());
    return params.delta;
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
