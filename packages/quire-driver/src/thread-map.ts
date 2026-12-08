import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface ThreadBinding {
  threadId: string;
  cwd: string;
  updatedAt: string;
}

interface MapFile {
  version: 1;
  bindings: Record<string, ThreadBinding>;
}

export class ThreadMap {
  private readonly bindings: Record<string, ThreadBinding>;
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
    this.bindings = this.load();
  }

  get(sessionId: string): ThreadBinding | undefined {
    return this.bindings[sessionId];
  }

  set(sessionId: string, binding: Omit<ThreadBinding, 'updatedAt'>): ThreadBinding {
    const value = { ...binding, updatedAt: new Date().toISOString() };
    this.bindings[sessionId] = value;
    this.save();
    return value;
  }

  delete(sessionId: string): boolean {
    if (!(sessionId in this.bindings)) return false;
    delete this.bindings[sessionId];
    this.save();
    return true;
  }

  list(): Array<[string, ThreadBinding]> {
    return Object.entries(this.bindings);
  }

  private load(): Record<string, ThreadBinding> {
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as MapFile;
      if (parsed.version !== 1 || typeof parsed.bindings !== 'object') return {};
      return parsed.bindings;
    } catch {
      return {};
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const payload: MapFile = { version: 1, bindings: this.bindings };
    const temp = join(dirname(this.file), `.${Date.now()}.tmp`);
    writeFileSync(temp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    renameSync(temp, this.file);
  }
}
