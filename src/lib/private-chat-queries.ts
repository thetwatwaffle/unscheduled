import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PrivateChat = { id: string; room_id: string; member_a: string; member_b: string; created_at: string };

/** Conversation index only: which private rooms belong to me and who is in them. Message text stays encrypted on the chat server. */
export const privateChatsOptions = queryOptions({
  queryKey: ["private-chats"],
  staleTime: 15_000,
  queryFn: async (): Promise<PrivateChat[]> => {
    const { data, error } = await supabase.from("private_chats").select("id,room_id,member_a,member_b,created_at").order("created_at", { ascending: false });
    if (error) throw new Error("Your private conversations could not be loaded.");
    return data;
  },
});
