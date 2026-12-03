import { z } from "zod";

export const CURRENT_WEBSITE_VERSION = "1.0.0.6";

const preparedUpdateNotes: Record<string, string> = {
  "1.0.0.6": `• Orders now follow a clear pending, accepted, shipping review, escrow, completed and cancelled journey.
• Buyers and staff can cancel eligible orders, with website-XMR refunds handled automatically where applicable.
• Buyers can open disputes after the required extension time for missing, wrong or unequal replacement items; staff can review evidence and award test XMR.
• The cart clearly explains that only website-XMR orders qualify for escrow and dispute review; direct payments require buyer acknowledgement.
• Members must acknowledge the Member Agreement rule by rule before entering the Vault.
• Vendor stores now include a harm-reduction guide and optional customer terms.
• Monthly featured-store positions and vendor Premium features are now available, including Priority Support.
• Admins can update member display names and login usernames without using a member's own username changes.

Real-XMR transfers are not live yet; escrow activity remains test XMR only.`,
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
