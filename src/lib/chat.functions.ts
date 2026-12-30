import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { chatEditSchema, chatMessageSchema, chatRemovalSchema, chatRoomClearSchema } from "./chat-schema";

export const sendChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(chatMessageSchema)
  .handler(async ({ context, data }) => {
    const attachments = data.attachments ?? [];
    // Pictures come only from the sender's own folder; the database checks each one again.
    if (attachments.some((path) => !path.startsWith(`${context.userId}/`))) return { success: false, message: "Your message could not be sent." };
    const { error } = await context.supabase.from("chat_messages").insert({ room_id: data.roomId, author_id: context.userId, body: data.body, reply_to_id: data.replyToId ?? null, attachments });
    if (error) return { success: false, message: error.code === "P0001" ? error.message : "Your message could not be sent." };
    return { success: true, message: "" };
  });

/** Authors only: the author filter here is repeated by a database trigger, so staff cannot rewrite others' words. */
export const editChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(chatEditSchema)
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.from("chat_messages")
      .update({ body: data.body })
      .eq("id", data.messageId).eq("author_id", context.userId).is("removed_at", null).select("id");
    if (error) return { success: false, message: "Your message could not be edited." };
    if (!rows?.length) return { success: false, message: "You can only edit your own messages." };
    return { success: true, message: "" };
  });

export const removeChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(chatRemovalSchema)
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.from("chat_messages")
      .update({ removed_at: new Date().toISOString(), removed_by: context.userId })
      .eq("id", data.messageId).is("removed_at", null).select("id,attachments");
    if (error) return { success: false, message: "The message could not be removed." };
    if (!rows?.length) return { success: false, message: "You can't remove that message." };
    const pictures = rows.flatMap((row) => row.attachments);
    if (pictures.length) {
      // The removal above was allowed by the member's own access; a failure here is picked up by the daily clean-up.
      try { const { removeChatImages } = await import("./chat-image-cleanup.server"); await removeChatImages(pictures); } catch { /* daily clean-up */ }
    }
    return { success: true, message: "Message removed." };
  });

export const restoreChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(chatRemovalSchema)
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.from("chat_messages")
      .update({ removed_at: null, removed_by: null })
      .eq("id", data.messageId).not("removed_at", "is", null).eq("removed_by", context.userId).select("id");
    if (error) return { success: false, message: "The message could not be restored." };
    if (!rows?.length) return { success: false, message: "Only the person who removed a message can put it back." };
    return { success: true, message: "Message restored." };
  });

const clearedRoomSchema = z.object({ removed: z.number().int().nonnegative(), pictures: z.array(z.string()) });

/** Deletes every message in one room for good. The database refuses anyone but an admin with an unlocked session. */
export const clearChatRoom = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(chatRoomClearSchema)
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("clear_chat_room", { _room: data.roomId });
    const cleared = clearedRoomSchema.safeParse(result);
    if (error || !cleared.success) return { success: false, removed: 0 };
    const pictures = cleared.data.pictures;
    if (pictures.length) {
      // The clear above was allowed by the admin's own access; a failure here is picked up by the daily clean-up.
      try {
        const { removeChatImages } = await import("./chat-image-cleanup.server");
        for (let at = 0; at < pictures.length; at += 200) await removeChatImages(pictures.slice(at, at + 200));
      } catch { /* daily clean-up */ }
    }
    return { success: true, removed: cleared.data.removed };
  });
