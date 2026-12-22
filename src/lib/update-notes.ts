import { z } from "zod";

export const CURRENT_WEBSITE_VERSION = "1.0.0.8";

const preparedUpdateNotes: Record<string, string> = {
  "1.0.0.8": `**Chat got a big upgrade**
• New look: full-screen rooms on phones, bigger text and a cleaner room list.
• Formatting: colors, rainbow, bold, italic, underline, headers, links and greentext. Tap ? in any room for the list.
• Reply to messages, edit your own and @mention members. Being tagged sends you an alert.
• Enter no longer sends by default. Change that and the text size under ?.
• Vendor shops can link straight to their own chat room.

**Private messages**
• Now PGP-encrypted with your own passphrase-protected key. The old private chat is retired.

**TRS Markets**
• View All Products: browse every listing, sort eight ways and filter by category.
• Cart prices are locked for 12 hours.
• Profile, account and shop text now autosaves.

**Games**
• New members-only Games area with Waffle Dash and Project Unscheduled.
• Waffle Dash: full roster, two tracks, voices and top scores. Best times save to your TRS account.
• Optional outfit packs: $9.99 per character, five outfits each.

**Your account**
• No PIN right after login. Your unlock code is only asked for after 20 minutes away or idle.
• Your panic code is now one emergency PIN of 6–8 digits. Update it on your Account page.
• Optional passkey unlock.
• Add your email at login so Forgot password works.
• Notifications by browser, or by email if you prefer.
• A setup reminder until your unlock code, passkey, notifications and PGP key are done.
• New members aren't asked for feedback in their first week.
• Vault: a Welcome back greeting and a short description on each button.
• Member pages load faster.

Real XMR is still NOT live.`,
  "1.0.0.7": `**New safety net for your account**
• Unlock code: set a 4–8 digit PIN that hides the member portal when the app is reopened, left idle for 5 minutes, or in the background for 1 minute.
• Panic code: a separate PIN that instantly locks your account if you're ever forced to unlock it.
• Five wrong unlock codes in a row locks the account automatically.
• "Lock my account" and "Sign out all devices" buttons on your Account page.
• Sign-ins now expire after 6 hours, and the login form no longer encourages saving your password.
• My sign-ins: review the last 180 days of your own sign-in history on your Account page.
• Private alerts help staff spot unusual sign-ins and duplicate sessions. Nothing is blocked automatically.
• Emergency account lock for duress situations. Ask staff privately how it works.

**Also new**
• Weekly feedback: every 7 days you'll be asked what you'd like to see changed. "None" is fine, but every answer is read.
• Membership tier benefits can now be adjusted as we gather your input. Paid tiers are still not active.
• Fixed an issue where membership changes could block access to pages.

Set your unlock and panic codes on your Account page. Real XMR is still NOT live.`,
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
