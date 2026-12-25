import { z } from "zod";
import type { SecurityLevel } from "./account-schema";

/** An unused invite link stops working this long after it was generated. */
export const INVITE_TTL_HOURS = 24;
/** Staff who are not owners may hold at most this many unused links at a time. */
export const STAFF_OPEN_INVITE_LIMIT = 3;
/** Owner decision: only owners generate links for now. Flip to true to open links to all staff, and update account_invite_issuer_allowed in the database to match, or staff links will not open. */
export const STAFF_INVITES_ENABLED = false;

/** Owner decision: a customer a vendor gave invite access to may make any number of links, and each link lets this many people join. */
export const CUSTOMER_LINK_MAX_JOINS = 5;
/** A vendor may give invite access to at most this many customers; grant_vendor_invite_access enforces the same number. */
export const VENDOR_INVITE_GRANT_LIMIT = 5;

/** linkJoins is set only for a vendor's customer: every link they make takes at most that many people, and they get no uncapped 24-hour link. */
export type InviteAllowance = { allowed: false } | { allowed: true; maxOpen: number | null; linkJoins?: number };

/** Owners: unlimited. Individually approved accounts and enabled staff: capped. */
export function inviteAllowance(isOwner: boolean, level: SecurityLevel, staffEnabled: boolean = STAFF_INVITES_ENABLED, individuallyAllowed: boolean = false, vendorGranted: boolean = false): InviteAllowance {
  if (isOwner) return { allowed: true, maxOpen: null };
  if (individuallyAllowed || (staffEnabled && level !== "member")) return { allowed: true, maxOpen: STAFF_OPEN_INVITE_LIMIT };
  if (vendorGranted) return { allowed: true, maxOpen: null, linkJoins: CUSTOMER_LINK_MAX_JOINS };
  return { allowed: false };
}

export function canCreateAnotherInvite(allowance: InviteAllowance, openCount: number) {
  return allowance.allowed && (allowance.maxOpen === null || openCount < allowance.maxOpen);
}

export type InviteStatus = "used" | "cancelled" | "expired" | "open";
/** A link with a people limit counts as used up once that many have joined. */
export function inviteStatus(invite: { used_at: string | null; revoked_at: string | null; expires_at: string; max_uses?: number | null }, nowMs: number, joined: number = 0): InviteStatus {
  if (invite.used_at || (invite.max_uses != null && joined >= invite.max_uses)) return "used";
  if (invite.revoked_at) return "cancelled";
  return Date.parse(invite.expires_at) <= nowMs ? "expired" : "open";
}

export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const checkInviteSchema = z.object({ token: inviteTokenSchema });
/** Owners may pick the vendor a new member is tied to; left empty, the link follows the creator's own shop. */
export const createInviteSchema = z.object({ vendorId: z.string().uuid().optional(), multiUse: z.boolean().optional() }).optional();
/** Owner decision: owners and individually approved accounts may also make a 24-hour link that many people can join with; a vendor's customers may not. */
export function canCreateMultiUseInvite(allowance: InviteAllowance) { return allowance.allowed && allowance.linkJoins === undefined; }
export const redeemInviteSchema = z.object({
  token: inviteTokenSchema,
  displayName: z.string().trim().min(1, "Enter a display name.").max(80, "Use no more than 80 characters.")
    .refine((value) => !value.includes("@") && !/[\u0000-\u001f\u007f]/.test(value), "Display names cannot contain @ or control characters."),
  password: z.string().min(12, "Use at least 12 characters.").max(72, "Use no more than 72 characters."),
});

/** 32 random bytes, URL-safe. Call only inside a handler or event, never at module scope. */
export function newInviteToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Only this fingerprint is stored, so a database reader cannot rebuild a working link. */
export async function hashInviteToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
