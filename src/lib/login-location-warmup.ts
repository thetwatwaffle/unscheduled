import type { MouseEvent } from "react";

// Call synchronously from the navigation click, not after awaiting navigation.
// Discard the reading: only the fresh sign-in request may be sent for checking.
export function warmUpLoginLocation(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (event.currentTarget.target && event.currentTarget.target !== "_self")) return;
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