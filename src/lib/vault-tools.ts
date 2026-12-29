import { securityLevels, type SecurityLevel } from "./account-schema";

/** Sections of the member hub, in the order they appear on the page. */
export const vaultToolSections = ["admin", "mod", "staff"] as const;
export type VaultToolSection = (typeof vaultToolSections)[number];

/** Every tool reachable from the hub. */
export const vaultToolKeys = [
  "inbox",
  "applications",
  "manage-accounts",
  "invite-links",
  "security-levels",
  "member-access",
  "page-text",
  "market-categories",
  "featured-vendors",
  "outfit-packs",
  "badges",
  "discord",
  "node-diagnostics",
  "all-orders",
  "shipping-review",
  "ip-bans",
  "login-security",
  "location-matches",
  "mute-members",
  "ban-members",
] as const;
export type VaultToolKey = (typeof vaultToolKeys)[number];

export const vaultToolLabels: Record<VaultToolKey, { label: string; detail: string }> = {
  "inbox": { label: "Inbox", detail: "Every admin task still waiting: store sign-offs, shipping proofs and disputes." },
  "applications": { label: "Applications", detail: "Review member vendor applications and supporting evidence." },
  "manage-accounts": { label: "Manage accounts", detail: "Create members and set their passwords." },
  "invite-links": { label: "Invite links", detail: "Generate, copy, and cancel one-time account invitations." },
  "security-levels": { label: "Security levels", detail: "Assign admin, mod, or staff to another member." },
  "member-access": { label: "Membership access", detail: "Grant tiers and control areas, channels, and member exceptions." },
  "page-text": { label: "Website content", detail: "Edit public and member wording and review private placement marks." },
  "market-categories": { label: "Market categories", detail: "Add and rename categories and subcategories." },
  "featured-vendors": { label: "Featured vendors", detail: "Choose the three monthly promoted store positions." },
  "outfit-packs": { label: "Outfit packs", detail: "Switch a Waffle Dash outfit pack on for a member who has paid." },
  "badges": { label: "Badges", detail: "Add badges, upload their pictures and hand them to members." },
  "discord": { label: "Discord", detail: "Send announcements and check linked server members." },
  "node-diagnostics": { label: "Node diagnostics", detail: "Explain pasted testnet probe output." },
  "all-orders": { label: "All market orders", detail: "Oversee every ongoing order and decide disputes." },
  "shipping-review": { label: "Shipping review", detail: "Verify vendor evidence before orders enter escrow." },
  "login-security": { label: "Sign-in security", detail: "Review member sign-in addresses and accounts using new ones." },
  "location-matches": { label: "Location matches", detail: "Review login location matches and switch site lockdown on or off." },
  "ip-bans": { label: "IP bans", detail: "Block a member and every IP observed for them." },
  "mute-members": { label: "Mute members", detail: "Sign a member out for 24 hours." },
  "ban-members": { label: "Ban & delete", detail: "Permanently delete a member's account." },
};

/** The tools listed under each heading. */
export const vaultSectionTools: Record<VaultToolSection, VaultToolKey[]> = {
  admin: ["inbox", "applications", "manage-accounts", "invite-links", "security-levels", "member-access", "page-text", "market-categories", "featured-vendors", "outfit-packs", "badges", "discord", "node-diagnostics", "all-orders", "shipping-review", "ip-bans", "login-security", "location-matches"],
  mod: ["shipping-review", "mute-members", "ban-members"],
  staff: ["mute-members"],
};

/** Heading text shown above each section, exactly as the owner wrote it. */
export const vaultSectionHeadings: Record<VaultToolSection, string> = {
  admin: "Admin Tools:",
  mod: "Mod Tools:",
  staff: "Staff Tools:",
};

/** A section is visible to its own level and to every level above it. */
const sectionMinimumLevel: Record<VaultToolSection, SecurityLevel> = {
  admin: "admin",
  mod: "moderator",
  staff: "staff",
};

export function vaultSectionsFor(level: SecurityLevel): VaultToolSection[] {
  return vaultToolSections.filter(
    (section) => securityLevels.indexOf(level) <= securityLevels.indexOf(sectionMinimumLevel[section]),
  );
}

export function showVendorApplicationLink(level: SecurityLevel, isVendor: boolean): boolean {
  return level === "admin" || !isVendor;
}
