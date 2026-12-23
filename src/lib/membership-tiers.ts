import type { SecurityLevel } from "./account-schema";

export const membershipTiers = [
  { id: "disciple", name: "The Disciple", rank: "Free tier", priceCents: 0 },
  { id: "privileged", name: "The Privileged", rank: "Low tier", priceCents: 500 },
  { id: "honored", name: "The Honored", rank: "Mid tier", priceCents: 1500 },
  { id: "exalted", name: "The Exalted", rank: "High tier", priceCents: 2500 },
] as const;

export type MembershipTierId = (typeof membershipTiers)[number]["id"];
export type AccessChoice = "allow" | "deny";

export const MEMBERSHIP_BILLING_INTERVAL = "month" as const;
export const FOUNDING_REQUIRED_HOURS = 50;

export function foundingWindowEnd(launchDate: string) {
  const start = new Date(`${launchDate}T00:00:00.000Z`);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, start.getUTCDate()));
}

export function membershipTier(id: string | null | undefined) {
  return membershipTiers.find((tier) => tier.id === id) ?? membershipTiers[0];
}

export function membershipTierRank(id: string | null | undefined) {
  return membershipTiers.findIndex((tier) => tier.id === id) + 1 || 1;
}

export const memberFeatures = [
  { id: "market", label: "Marketplace & vendor pages", description: "Stores, listings, cart, vendor applications and store management." },
  { id: "chat", label: "Group chat", description: "The community chat area; individual channels can add further rules." },
  { id: "messages", label: "Private messages", description: "The website's private-message area." },
  { id: "members", label: "Member directory", description: "Member profiles and friend discovery pages." },
  { id: "escrow", label: "Testnet deposits", description: "The member testnet deposit page." },
  { id: "orders", label: "Orders", description: "Buyer orders, store orders and order details." },
] as const;
export type MemberFeature = (typeof memberFeatures)[number]["id"];

export function memberFeatureForPath(pathname: string): MemberFeature | null {
  if (pathname === "/chat" || pathname === "/chat-emojis") return "chat";
  if (pathname === "/messages" || pathname === "/pgp-messages") return "messages";
  if (pathname === "/escrow") return "escrow";
  if (pathname === "/members" || pathname.startsWith("/members/")) return "members";
  if (pathname.startsWith("/orders") || pathname === "/vendor-orders") return "orders";
  if (pathname === "/vendor-premium") return "market";
  if (pathname.startsWith("/market") || pathname === "/cart" || pathname === "/vendor" || pathname === "/vendor-apply") return "market";
  return null;
}

/** Staff tools must remain usable; membership rules apply to ordinary members. */
export function hasFeatureAccess(level: SecurityLevel, tier: MembershipTierId, minimum: MembershipTierId, override?: AccessChoice) {
  if (level !== "member") return true;
  if (override) return override === "allow";
  return membershipTierRank(tier) >= membershipTierRank(minimum);
}

/** Dynamic member pages share one editable copy rather than one copy per record ID. */
export function memberContentPath(pathname: string) {
  if (/^\/market\/product\/[^/]+$/.test(pathname)) return "/market/product/$productId";
  if (/^\/market\/[^/]+$/.test(pathname)) return "/market/$vendorId";
  if (/^\/market\/[^/]+\/drawing$/.test(pathname)) return "/market/$vendorId/drawing";
  if (/^\/members\/[^/]+$/.test(pathname)) return "/members/$userId";
  if (/^\/orders\/[^/]+$/.test(pathname)) return "/orders/$orderId";
  return pathname;
}
