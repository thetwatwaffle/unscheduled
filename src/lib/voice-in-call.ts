import { useSyncExternalStore } from "react";

/**
 * Whether this page is connected to a voice chat right now. The device lock reads it: being in a call counts
 * as using TRS (owner, 28 Dec 2026). It only delays the lock on this page; the server still decides what is unlocked.
 */
const calls = new Set<object>();
const listeners = new Set<() => void>();

/** Each call marks itself with its own token, so one call ending never hides another that is still going. */
export function markVoiceCall(token: object, connected: boolean) {
  const before = calls.size > 0;
  if (connected) calls.add(token); else calls.delete(token);
  if (before !== calls.size > 0) listeners.forEach((tell) => tell());
}

export function inVoiceCall() { return calls.size > 0; }

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}

export function useInVoiceCall() {
  return useSyncExternalStore(subscribe, inVoiceCall, () => false);
}
