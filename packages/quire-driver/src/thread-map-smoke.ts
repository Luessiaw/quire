import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ThreadMap } from './thread-map.ts';

const dir = mkdtempSync(join(tmpdir(), 'quire-map-'));
const file = join(dir, 'threads.json');
const first = new ThreadMap(file);
first.set('session-a', { threadId: 'thread-1', cwd: '/work' });
const second = new ThreadMap(file);
const binding = second.get('session-a');
console.log('binding:', JSON.stringify(binding));
if (binding?.threadId !== 'thread-1') throw new Error('mapping did not persist');
console.log('thread-map: ok');
rmSync(dir, { recursive: true, force: true });
