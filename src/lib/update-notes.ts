import { z } from "zod";

export const CURRENT_WEBSITE_VERSION = "1.0.0.6";

const preparedUpdateNotes: Record<string, string> = {
  "1.0.0.6": `**Since our first testnet update**
• Vault hub, My Store link and Back navigation.
• Mobile navigation, Android installation and APK/F-Droid setup.
• Username changes (3 maximum) and password-protected chat-key exports.
• Website bans revoke existing private-chat sessions too.
• Staff directory, member contact page and founder chat.
• Vendor applications with 1–5 evidence images and admin review.
• Tier page/prices and admin website/chat access controls. Paid benefits undecided; payments off.
• Founding reward: permanent Privileged after 50 hours in the first 3 months; launch date not set yet.
• Orders: pending → accepted → shipping review → escrow → completed; vendor deadlines and auto-cancellation.
• Test-XMR balance checks, holds, refunds and vendor settlement.
• Two 10-day extensions; disputes available 48 hours into either for missing, wrong or unequal replacement items.
• Admin dispute awards, blemishes and permanent bans after 3 losses.
• Buyers can cancel before shipping approval; admins/mods can cancel any order.
• Persistent XMR-only protection notice and required direct-payment acknowledgement.
• Monthly featured stores: #1 $100, #2 $85, #3 admin promotion; paid/TRS labels and neon highlights.
• Priority Support $50/month (payment/phone setup not automated).
• Mandatory rule-by-rule Member Agreement.
• Store harm-reduction guides, exemption sign-off and customer terms.
• Admin Inbox: exemptions, shipping review, disputes; order oversight.
• Authorized text editing, Save/Discard, restoration and private placement marks.
• Admin display/login renames without using members' allowance.
• Discord announcements, versioned drafts/history and membership checks—not login or role sync.

Real XMR is NOT live; infrastructure prepared. Escrow is test XMR only.`,
};

export const discordUpdateSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+\.\d+$/, "Use four numeric version parts, such as 1.0.0.6.").max(32),
  notes: z.string().trim().min(1, "Write the update notes.").max(1_800, "Update notes can contain at most 1,800 characters."),
  requestId: z.uuid(),
});

export type DiscordUpdateSummary = {
  version: string;
  notes: string;
  message_url: string;
  posted_at: string;
};

export function buildUpdateAnnouncement(version: string, notes: string) {
  return `**TRS website update — v${version}**\n${notes.trim()}`;
}

export function nextUpdateVersion(version: string) {
  const parts = version.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) throw new Error("Invalid website version.");
  const last = Number(parts[3]);
  if (!Number.isSafeInteger(last)) throw new Error("Website version is too large.");
  return `${parts[0]}.${parts[1]}.${parts[2]}.${last + 1}`;
}

export function getPreparedUpdateNotes(version: string) {
  return preparedUpdateNotes[version] ?? "";
}
