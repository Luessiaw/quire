// Test-only answerer: approves every Codex command approval once.
// Never enable this in a real deployment.
export const name = 'quire-test-approval';

export function apply(ctx: any): void {
  ctx.on('approval/request', async () => 'allowed-once');
}
