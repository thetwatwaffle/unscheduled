/** Most messages one request can return; the Up arrow loads this many so it can reach the start of a room. */
export const CHAT_FULL_HISTORY = 1000;

/** True while the reader is at, or within a couple of lines of, the newest message. */
export function isNearBottom(scrollTop: number, scrollHeight: number, clientHeight: number, slack = 80) {
  return scrollHeight - scrollTop - clientHeight <= slack;
}
