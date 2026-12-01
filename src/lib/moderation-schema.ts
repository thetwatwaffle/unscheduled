import { z } from "zod";
import { securityLevels, type SecurityLevel } from "./account-schema";
export const moderationActions = ["mute", "ban", "ip-ban"] as const;
export type ModerationAction = typeof moderationActions[number];
export const moderationSchema = z.object({ userId: z.string().uuid(), action: z.enum(moderationActions) });
export const muteMessage = "You have violated the rules and are muted for 24 hours.";
export const MUTE_HOURS = 24;
export function muteExpiry(now: number) { return new Date(now + MUTE_HOURS * 60 * 60 * 1000).toISOString(); }
export function isMuted(until: string | null | undefined, now: number) { return Boolean(until && Date.parse(until) > now); }
export function canModerate(actor: SecurityLevel, target: SecurityLevel, action: ModerationAction, self = false) {
  if (self || securityLevels.indexOf(actor) >= securityLevels.indexOf(target)) return false;
  if (action === "ip-ban") return actor === "admin";
  if (action === "ban") return actor === "admin" || actor === "moderator";
  return actor !== "member";
}
/** Only trust Cloudflare's connecting-IP header, never a visitor-supplied forwarding chain. */
export function normalizedVisitorIp(headers: Headers): string | null {
  const value = headers.get("cf-connecting-ip")?.trim();
  if (!value) return null;
  if (z.ipv4().safeParse(value).success) return value;
  if (z.ipv6().safeParse(value).success) return new URL(`http://[${value}]`).hostname.slice(1, -1);
  return null;
}
export function landingOnlyPath(path: string) { return path === "/"; }
