import { z } from "zod";

export const discordAnnouncementSchema = z.object({
  kind: z.literal("announcement"),
  content: z.string().trim().min(1, "Write an announcement.").max(2_000, "Announcements can contain at most 2,000 characters."),
  requestId: z.uuid(),
});

export const discordMemberCheckSchema = z.object({ userId: z.uuid() });

export function canManageDiscord(isAdmin: boolean, active: boolean) {
  return isAdmin && active;
}

export function announcementPayload(data: z.infer<typeof discordAnnouncementSchema>) {
  return {
    content: data.content,
    allowed_mentions: { parse: [] },
    nonce: data.requestId.replaceAll("-", "").slice(0, 24),
    enforce_nonce: true,
  };
}