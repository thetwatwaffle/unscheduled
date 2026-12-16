/**
 * Which upgrades the current player owns.
 *
 * ============================================================================
 * TODO BEFORE ANY UPGRADE IS SOLD — THIS IS A LOCAL DEV STUB, NOT REAL OWNERSHIP
 * ============================================================================
 * Right now ownership is read from the browser's localStorage, which anyone can
 * edit. That is fine only while nothing is for sale.
 *
 * Before real purchases exist, getOwnedUpgrades() must instead ask the SERVER
 * for the signed-in user's entitlements, e.g. a purchases/entitlements table
 * that is written ONLY by a server-side payment webhook (such as Stripe's) and
 * that the browser can read but never write. Ownership must not be something
 * the browser can fake.
 *
 * At that point the localStorage stub below must be removed, or ignored in
 * production builds and kept for local testing only.
 * ============================================================================
 */
import type { OwnedUpgrades } from "./upgrades";

export const DEV_OWNED_KEY = "game.devOwnedUpgrades";

function readDevStub(): OwnedUpgrades {
  try {
    const raw = window.localStorage.getItem(DEV_OWNED_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: OwnedUpgrades = {};
    for (const [id, level] of Object.entries(parsed)) {
      if (typeof level === "number" && Number.isFinite(level) && level > 0) out[id] = Math.floor(level);
    }
    return out;
  } catch {
    return {};
  }
}

/** Upgrade id -> owned level. Async on purpose: the real version is a server call. */
export async function getOwnedUpgrades(): Promise<OwnedUpgrades> {
  if (typeof window === "undefined") return {};
  return readDevStub();
}

/** Dev panel only. Has no meaning once ownership comes from the server. */
export function setDevOwnedUpgrades(owned: OwnedUpgrades): void {
  try {
    window.localStorage.setItem(DEV_OWNED_KEY, JSON.stringify(owned));
  } catch {
    /* storage unavailable: nothing to save */
  }
}
