import type { WaClient } from 'zapo-js'

export interface CallHandle {
  /** Call id sent in the offer, needed to terminate it. */
  callId: string
  /** Our device JID used as call-creator (LID when calling a LID). */
  creator: string
  /** Number of recipient devices the offer was encrypted for. */
  devices: number
  /** Hang up. */
  terminate(): Promise<unknown>
}

/** Start ringing `toJid`. Pass the @lid JID for contacts that moved to LID addressing. */
export function offerCall(client: WaClient, toJid: string): Promise<CallHandle>

/** Ring `toJid` for `ringMs` (default 20000), then hang up so it lands as a missed call. */
export function missedCall(
  client: WaClient,
  toJid: string,
  options?: { ringMs?: number },
): Promise<{ callId: string; devices: number }>
