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

type FileChange = {
  path?: string;
  kind?: { type?: string; move_path?: string | null };
  diff?: string;
};

function parseFileDiff(diff: unknown, kind?: string): { oldText: string | null; newText: string } {
  if (typeof diff !== 'string') return { oldText: null, newText: '' };
  const normalized = diff.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const firstHunk = lines.findIndex((line) => line.startsWith('@@'));
  const hasHeader = lines.some((line) => line.startsWith('diff --git ')
    || line.startsWith('--- ') || line.startsWith('+++ ') || line.startsWith('index '));
  const looksLikeDiff = firstHunk !== -1 || hasHeader
    || lines.some((line) => line.startsWith('+') || line.startsWith('-') || line.startsWith(' '));
  if (!looksLikeDiff || (kind === 'add' && firstHunk === -1 && !hasHeader)) {
    const content = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
    return kind === 'delete'
      ? { oldText: content, newText: '' }
      : { oldText: null, newText: content };
  }
  const relevant = firstHunk === -1 ? lines : lines.slice(firstHunk + 1);
  const oldLines: string[] = [];
  const newLines: string[] = [];
  for (const line of relevant) {
    if (line.startsWith('@@') || line.startsWith('\\')) continue;
    if (firstHunk === -1 && (line.startsWith('diff --git ') || line.startsWith('--- ') || line.startsWith('+++ ') || line.startsWith('index '))) continue;
    if (line.startsWith('+')) newLines.push(line.slice(1));
    else if (line.startsWith('-')) oldLines.push(line.slice(1));
    else if (line.startsWith(' ')) {
      oldLines.push(line.slice(1));
      newLines.push(line.slice(1));
    }
  }
  return {
    oldText: oldLines.length > 0 ? oldLines.join('\n') : null,
    newText: newLines.join('\n'),
  };
}

function diffShape(diff: string): string {
  return diff.replace(/\r\n/g, '\n').split('\n').slice(0, 8).map((line) => {
    let marker = 'raw';
    if (line.startsWith('@@')) marker = '@@';
    else if (line.startsWith('+++')) marker = '+++';
    else if (line.startsWith('---')) marker = '---';
    else if (line.startsWith('***')) marker = '***';
    else if (line.startsWith('+')) marker = '+';
    else if (line.startsWith('-')) marker = '-';
    else if (line.startsWith(' ')) marker = ' ';
    return `${marker}${line.length}`;
  }).join('|');
}

let nextMessage = 1;

export class TurnProjector {
  private readonly turn: number;
  private step: number;
  private readonly deltas: string[] = [];
  private readonly tools = new Map<string, { command?: string; cwd?: string; output: string; started: boolean; file?: boolean }>();
  private readonly fileItems = new Map<string, FileChange[]>();
  private readonly usages = new Map<string, Record<string, number | undefined>>();
  private readonly times: number[] = [];
  private readonly reasoningParts = new Map<number, string>();
  private readonly reasoningLogged = new Set<string>();
  private assistantMessages = 0;
  private stepAssistantCount = 0;

  constructor(
    private readonly threadId: string,
    turn: number,
    private readonly options: ProjectorOptions = {},
  ) {
    this.turn = turn;
    this.step = options.step ?? 1;
  }

  private stepTransition(): DshEvent[] {
    if (this.stepAssistantCount === 0 || this.tools.size > 0) return [];
    const previous = this.step;
    this.step += 1;
    this.stepAssistantCount = 0;
    return [
      { type: 'step/end', data: { turn: this.turn, step: previous } },
      { type: 'step/start', data: { turn: this.turn, step: this.step } },
    ];
  }

  private streamFor(text: string): AssistantStreamRecord[] {
    if (!text) return [];
    return [{
      type: 'text-chunks',
      time0: this.times[0] ?? Date.now(),
      index: 0,
      dt: this.times.slice(1).map((time, index) => Math.max(0, time - this.times[index]!)),
      texts: this.deltas.length > 0 ? [...this.deltas] : [text],
    }];
  }

  private takeReasoning(): any[] {
    if (this.reasoningParts.size === 0) return [];
    const text = [...this.reasoningParts.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, value]) => value)
      .filter(Boolean)
      .join('\n');
    this.reasoningParts.clear();
    return text ? [{ type: 'reasoning' as const, text }] : [];
  }

  private assistantEvent(content: any[], stream: AssistantStreamRecord[], id?: string): DshEvent {
    const blocks = [...this.takeReasoning(), ...content];
    return {
      type: 'assistant/message',
      data: {
        turn: this.turn,
        step: this.step,
        stream,
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
        message: {
          id: id ?? `msg_codex_${Date.now()}_${nextMessage++}`,
          role: 'assistant' as const,
          content: blocks,
          source: {
            kind: 'model' as const,
            provider: this.options.provider ?? 'codex',
            model: this.options.model ?? 'codex',
          },
        },
      },
    };
  }

  private fileToolView(changes: FileChange[]): { name: 'edit' | 'write'; arguments: string; meta: { diffs: any[] }; summary: string } {
    const first = changes[0]!;
    const firstParsed = parseFileDiff(first.diff, first.kind?.type);
    const allAdd = changes.every((change) => change.kind?.type === 'add');
    const name = allAdd ? 'write' : 'edit';
    const filePath = first.path ?? '';
    const args = name === 'write'
      ? { file_path: filePath, content: firstParsed.newText }
      : { file_path: filePath, old_string: firstParsed.oldText ?? '', new_string: firstParsed.newText };
    const diffs = changes.map((change) => {
      const kind = change.kind?.type;
      const parsed = parseFileDiff(change.diff, kind);
      return {
        path: change.path ?? '',
        oldText: kind === 'add' ? null : parsed.oldText,
        newText: kind === 'delete' ? '' : parsed.newText,
      };
    });
    const summary = changes.map((change) => change.path ?? '').filter(Boolean).join('\n') || '文件变更';
    return { name, arguments: JSON.stringify(args), meta: { diffs }, summary };
  }

  private debugFileChanges(changes: FileChange[]): void {
    for (const change of changes) {
      const kind = change.kind?.type;
      const parsed = parseFileDiff(change.diff, kind);
      if (kind !== 'delete' && parsed.newText.length === 0 && typeof change.diff === 'string' && change.diff.length > 0) {
        console.error(`[quire] fileChange parse-empty path=${change.path ?? '-'} kind=${kind ?? '-'} diffLen=${change.diff.length} shape=${diffShape(change.diff)}`);
      }
    }
  }

  private startFileTool(itemId: string, changes: FileChange[]): DshEvent[] {
    if (this.tools.has(itemId) || changes.length === 0) return [];
    this.debugFileChanges(changes);
    const view = this.fileToolView(changes);
    const text = this.deltas.join('');
    const content: any[] = [];
    if (text) content.push({ type: 'text' as const, text });
    content.push({ type: 'tool-call' as const, id: itemId, name: view.name, arguments: view.arguments });
    const events = this.stepTransition();
    const assistant = this.assistantEvent(content, this.streamFor(text), `msg_codex_call_${itemId}`);
    this.tools.set(itemId, { output: '', started: true, file: true });
    this.deltas.length = 0;
    this.times.length = 0;
    this.assistantMessages += 1;
    this.stepAssistantCount += 1;
    events.push(assistant);
    events.push({
      type: 'tool/call',
      data: {
        turn: this.turn, step: this.step, callId: itemId, name: view.name, arguments: view.arguments,
      },
    });
    return events;
  }

  private finishFileTool(itemId: string, changes: FileChange[], status: string): DshEvent[] {
    this.fileItems.delete(itemId);
    if (!this.tools.has(itemId) || changes.length === 0) return [];
    const view = this.fileToolView(changes);
    const failed = status === 'failed' || status === 'declined';
    const message = {
      id: `msg_codex_tool_${itemId}`,
      role: 'tool' as const,
      content: [{ type: 'text' as const, text: view.summary }],
      source: { kind: 'tool' as const, callId: itemId },
      toolCallId: itemId,
      ...(failed ? { isError: true } : {}),
    };
    this.tools.delete(itemId);
    return [{
      type: 'tool/result',
      data: {
        turn: this.turn,
        step: this.step,
        message,
        meta: view.meta,
        ...(failed ? { error: { name: 'CodexFileChange', code: 'FAILED', reason: `file change ${status}` } } : {}),
      },
    }];
  }

  flushText(): DshEvent[] {
    const text = this.deltas.join('');
    if (!text) return [];
    const events = this.stepTransition();
    const event = this.assistantEvent([{ type: 'text' as const, text }], this.streamFor(text));
    this.deltas.length = 0;
    this.times.length = 0;
    this.assistantMessages += 1;
    this.stepAssistantCount += 1;
    events.push(event);
    return events;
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
      const events = this.stepTransition();
      this.deltas.push(params.delta);
      this.times.push(Date.now());
      return { delta: params.delta, events };
    }
    if (notification.method === 'item/reasoning/summaryTextDelta') {
      if (typeof params.delta !== 'string' || params.delta.length === 0) return { events: [] };
      const index = typeof params.summaryIndex === 'number' ? params.summaryIndex : 0;
      const key = `${params.itemId ?? ''}:${index}`;
      if (!this.reasoningLogged.has(key)) {
        this.reasoningLogged.add(key);
        console.error(`[quire] reasoning summary item=${params.itemId ?? '-'} index=${index}`);
      }
      this.reasoningParts.set(index, (this.reasoningParts.get(index) ?? '') + params.delta);
      return { events: [] };
    }
    if (notification.method === 'item/reasoning/textDelta') {
      if (typeof params.delta !== 'string' || params.delta.length === 0) return { events: [] };
      const key = `text:${params.itemId ?? ''}`;
      if (!this.reasoningLogged.has(key)) {
        this.reasoningLogged.add(key);
        console.error(`[quire] reasoning text item=${params.itemId ?? '-'}`);
      }
      return { events: [] };
    }
    if (notification.method === 'item/reasoning/summaryPartAdded') {
      const index = typeof params.summaryIndex === 'number' ? params.summaryIndex : 0;
      if (!this.reasoningParts.has(index)) this.reasoningParts.set(index, '');
      return { events: [] };
    }
    if (notification.method === 'item/started' && params.item?.type === 'commandExecution') {
      const item = params.item;
      const args = JSON.stringify({ command: item.command, description: 'Codex command', workdir: item.cwd });
      const text = this.deltas.join('');
      const content: any[] = [];
      if (text) content.push({ type: 'text' as const, text });
      content.push({ type: 'tool-call' as const, id: item.id, name: 'bash', arguments: args });
      const events = this.stepTransition();
      const assistant = this.assistantEvent(content, this.streamFor(text), `msg_codex_call_${item.id}`);
      this.tools.set(item.id, { command: item.command, cwd: item.cwd, output: '', started: true });
      this.deltas.length = 0;
      this.times.length = 0;
      this.assistantMessages += 1;
      this.stepAssistantCount += 1;
      events.push(assistant);
      events.push({
        type: 'tool/call',
        data: {
          turn: this.turn, step: this.step, callId: item.id, name: 'bash',
          arguments: args,
        },
      });
      return { events };
    }
    if (notification.method === 'item/started' && params.item?.type === 'fileChange') {
      const item = params.item;
      const changes: FileChange[] = Array.isArray(item.changes) ? item.changes : [];
      this.fileItems.set(item.id, changes);
      return { events: this.startFileTool(item.id, changes) };
    }
    if (notification.method === 'item/fileChange/patchUpdated') {
      const itemId = params.itemId;
      if (typeof itemId !== 'string' || (!this.fileItems.has(itemId) && !this.tools.has(itemId))) return { events: [] };
      const changes: FileChange[] = Array.isArray(params.changes) ? params.changes : [];
      this.fileItems.set(itemId, changes);
      return { events: this.startFileTool(itemId, changes) };
    }
    if (notification.method === 'thread/tokenUsage/updated') {
      const usage = params.tokenUsage?.last ?? params.tokenUsage?.total;
      if (usage && typeof usage === 'object') {
        this.usages.set(params.turnId, {
          inputTokens: usage.inputTokens,
          cachedInputTokens: usage.cachedInputTokens,
          cacheWriteInputTokens: usage.cacheWriteInputTokens,
          outputTokens: usage.outputTokens,
          reasoningOutputTokens: usage.reasoningOutputTokens,
          totalTokens: usage.totalTokens,
        });
      }
      return { events: [] };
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
      this.tools.delete(item.id);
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
    if (notification.method === 'item/completed' && params.item?.type === 'fileChange') {
      const item = params.item;
      const changes: FileChange[] = Array.isArray(item.changes) ? item.changes : (this.fileItems.get(item.id) ?? []);
      const events = this.startFileTool(item.id, changes);
      events.push(...this.finishFileTool(item.id, changes, item.status ?? 'completed'));
      return { events };
    }
    return { events: [] };
  }

  finish(result: TurnResult, options: { model?: string; provider?: string } = {}): DshEvent[] {
    const provider = options.provider ?? this.options.provider ?? 'codex';
    const model = options.model ?? this.options.model ?? 'codex';
    const text = this.assistantMessages > 0
      ? this.deltas.join('')
      : (this.deltas.join('') || result.text);
    const stream = this.streamFor(text);
    const raw = this.usages.get(result.turnId);
    const cached = raw?.cachedInputTokens ?? 0;
    const cacheWrite = raw?.cacheWriteInputTokens ?? 0;
    const input = Math.max(0, (raw?.inputTokens ?? 0) - cached - cacheWrite);
    const output = raw?.outputTokens ?? 0;
    const breakdownTotal = input + cached + cacheWrite + output;
    const usage = raw
      ? {
        inputTokens: input,
        outputTokens: output,
        cacheReadTokens: cached,
        cacheWriteTokens: cacheWrite,
        ...(raw.reasoningOutputTokens ? { reasoningTokens: raw.reasoningOutputTokens } : {}),
        ...(raw.totalTokens !== undefined && raw.totalTokens === breakdownTotal ? { totalTokens: raw.totalTokens } : {}),
      }
      : undefined;
    const emitFinal = text.length > 0 || this.assistantMessages === 0 || result.status !== 'completed' || usage !== undefined || this.reasoningParts.size > 0;
    const pendingResults: DshEvent[] = [...this.tools.keys()].map((id) => ({
      type: 'tool/result',
      data: {
        turn: this.turn,
        step: this.step,
        message: {
          id: `msg_codex_tool_${id}`,
          role: 'tool' as const,
          content: [{ type: 'text' as const, text: '工具调用在 turn 结束前未返回结果。' }],
          source: { kind: 'tool' as const, callId: id },
          toolCallId: id,
          isError: true,
        },
        error: {
          name: 'CodexInterrupted',
          code: 'ABORTED',
          reason: 'tool call did not settle before turn end',
        },
      },
    }));
    const events: DshEvent[] = [...pendingResults];
    this.tools.clear();
    this.fileItems.clear();
    if (emitFinal) {
      const content = [...this.takeReasoning(), ...(text ? [{ type: 'text' as const, text }] : [])];
      const message = {
        id: `msg_codex_${Date.now()}_${nextMessage++}`,
        role: 'assistant' as const,
        content,
        source: { kind: 'model' as const, provider, model },
      };
      events.push(...this.stepTransition());
      events.push({
        type: 'assistant/message',
        data: {
          turn: this.turn,
          step: this.step,
          message,
          stream,
          ...(usage === undefined ? {} : { usage }),
          ...(result.status === 'completed' ? {} : { interrupted: true as const }),
        },
      });
      this.stepAssistantCount += 1;
    }
    events.push({ type: 'step/end', data: { turn: this.turn, step: this.step } });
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
