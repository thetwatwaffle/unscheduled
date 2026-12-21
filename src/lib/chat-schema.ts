import { z } from "zod";

export const MAX_CHAT_BODY = 2000;

export const chatMessageSchema = z.object({
  roomId: z.uuid(),
  body: z.string().trim().min(1, "Write something first.").max(MAX_CHAT_BODY, "Keep messages under 2000 characters."),
  replyToId: z.uuid().optional(),
});

export const chatEditSchema = z.object({
  messageId: z.uuid(),
  body: z.string().trim().min(1, "Write something first.").max(MAX_CHAT_BODY, "Keep messages under 2000 characters."),
});

export const chatRemovalSchema = z.object({ messageId: z.uuid() });

export function chatBodyPreview(body: string) {
  return body.length > 120 ? `${body.slice(0, 120)}…` : body;
}
