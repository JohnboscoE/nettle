/**
 * The validity window of a user-decryption permit, made safe against a wrong local clock.
 *
 * The relayer-sdk refuses a start later than the local clock ("startTimestamp is set in the future"), and the
 * relayer checks the window against chain time. With a clock running a day slow, a one-day permit starting at the
 * local time is already expired when it arrives, and the relayer answers only "Transaction simulation failed"
 * (seen on 2026-12-23, clock 28.5 h behind). So: start at the earlier of the two clocks, and stay valid until at
 * least one day after the later one. Without a chain time this is the plain one-day permit from the local clock.
 */
export const DAY = 86_400;
export const MAX_PERMIT_DAYS = 365; // relayer-sdk 0.4.5 MAX_USER_DECRYPT_DURATION_DAYS

export function permitWindow(localNow: number, chainNow?: number): { start: number; days: number } {
  const chain = chainNow ?? localNow;
  const start = Math.min(localNow, chain) - (chainNow === undefined ? 0 : 60);
  const until = Math.max(localNow, chain) + DAY;
  const days = Math.min(MAX_PERMIT_DAYS, Math.max(1, Math.ceil((until - start) / DAY)));
  return { start, days };
}
