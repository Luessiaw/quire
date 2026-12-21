// Quire browser brand layer. The host half is intentionally empty; the client
// half carries the slot occupants, theme tokens and visible-copy adapter.
export const name = 'quire-web';

export function apply() {
  // No host-side state. The client module loader serves ./client from the same
  // package because package.json declares dsh.client.
}
