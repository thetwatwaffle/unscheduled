import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ChatEmoji = { id: string; name: string; path: string; created_by: string; created_at: string };

/** The shared custom emoji list: the same for every member. */
export const chatEmojisOptions = queryOptions({
  queryKey: ["chat-emojis"],
  staleTime: 60_000,
  queryFn: async (): Promise<ChatEmoji[]> => {
    const { data, error } = await supabase.from("chat_emojis").select("id,name,path,created_by,created_at").order("created_at", { ascending: false }).order("id").limit(250);
    if (error) throw new Error("Emojis could not be loaded.");
    return data;
  },
});

export function chatEmojiMap(list: readonly ChatEmoji[]): Map<string, ChatEmoji> {
  return new Map(list.map((emoji) => [emoji.name, emoji]));
}
