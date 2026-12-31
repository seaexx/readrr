const QUIET_DAYS = 7;

// True once an accepted swap has gone a week without a message or any change to
// the swap itself (accepting, meetup plans, or someone choosing to keep going).
export function isSwapQuiet(updatedAt: string, lastMessageAt?: string): boolean {
  const last = Math.max(Date.parse(updatedAt), lastMessageAt ? Date.parse(lastMessageAt) : 0);
  return Date.now() - last > QUIET_DAYS * 24 * 60 * 60 * 1000;
}
