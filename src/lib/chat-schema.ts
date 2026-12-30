import { z } from "zod";
import { CHAT_IMAGE_PATH, MAX_CHAT_IMAGES } from "./chat-uploads";

export const MAX_CHAT_BODY = 2000;

/** A message needs words or at least one picture. */
export const chatMessageSchema = z.object({
  roomId: z.uuid(),
  body: z.string().trim().max(MAX_CHAT_BODY, "Keep messages under 2000 characters."),
  replyToId: z.uuid().optional(),
  attachments: z.array(z.string().regex(CHAT_IMAGE_PATH)).max(MAX_CHAT_IMAGES, "A message can carry up to 10 pictures.").optional(),
}).refine((message) => message.body.length >= 1 || (message.attachments?.length ?? 0) >= 1, { message: "Write something first.", path: ["body"] });

export const chatEditSchema = z.object({
  messageId: z.uuid(),
  body: z.string().trim().min(1, "Write something first.").max(MAX_CHAT_BODY, "Keep messages under 2000 characters."),
});

export const chatRemovalSchema = z.object({ messageId: z.uuid() });

/** Clearing a whole room. Who may do it is decided by the database (clear_chat_room): admins only. */
export const chatRoomClearSchema = z.object({ roomId: z.uuid() });

export function chatBodyPreview(body: string) {
  return body.length > 120 ? `${body.slice(0, 120)}…` : body;
}
