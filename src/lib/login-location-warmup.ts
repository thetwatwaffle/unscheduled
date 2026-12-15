import type { MouseEvent } from "react";
import { locationCheckPaused } from "./location-failsafe";

// Call synchronously from the navigation click, not after awaiting navigation.
// Discard the reading: only the fresh sign-in request may be sent for checking.
export function isPlainSameTabClick(event: MouseEvent<HTMLAnchorElement>) {
  return !(event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (event.currentTarget.target && event.currentTarget.target !== "_self"));
}

export function warmUpLoginLocation(event: MouseEvent<HTMLAnchorElement>) {
  if (locationCheckPaused() || !isPlainSameTabClick(event)) return;
  try {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      () => {},
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  } catch {
    // Warm-up is best effort; never block navigation or reveal a failure reason.
  }
}

// Background GPS kept warm between the landing-page click and sign-in. Readings are
// discarded here as well: only the fresh reading taken at sign-in is ever sent.
const WATCH_LIMIT_MS = 5 * 60 * 1000;
const NOTICE_KEY = "trs-login-notice-seen";
let watchId: number | null = null;
let watchTimer: ReturnType<typeof setTimeout> | null = null;

export function stopLoginLocationWatch() {
  if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  if (watchId === null) return;
  const id = watchId;
  watchId = null;
  try { navigator.geolocation.clearWatch(id); } catch { /* best effort */ }
}

/** Call synchronously from a click. Returns false when the browser cannot start it. */
export function startLoginLocationWatch(onFirstResponse?: () => void): boolean {
  stopLoginLocationWatch();
  let answered = false;
  const first = () => { if (answered) return; answered = true; onFirstResponse?.(); };
  try {
    if (locationCheckPaused() || typeof navigator === "undefined" || !navigator.geolocation) return false;
    watchId = navigator.geolocation.watchPosition(
      () => first(),
      (error) => { if (error.code === 1) stopLoginLocationWatch(); first(); },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    watchTimer = setTimeout(stopLoginLocationWatch, WATCH_LIMIT_MS);
    return true;
  } catch {
    return false;
  }
}

export function hasSeenLoginNotice() {
  try { return window.localStorage.getItem(NOTICE_KEY) === "1"; } catch { return false; }
}
export function markLoginNoticeSeen() {
  try { window.localStorage.setItem(NOTICE_KEY, "1"); } catch { /* shown again next time */ }
}
