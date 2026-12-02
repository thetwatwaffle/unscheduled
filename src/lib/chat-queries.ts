import { useEffect } from "react";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const CHAT_PAGE_SIZE = 100;

export type ChatRoom = { id: string; slug: string; name: string; description: string | null };

export function chatMessagesKey(roomId: string, limit: number) {
  return ["chat-messages", roomId, { limit }] as const;
}

export const chatRoomsOptions = queryOptions({
  queryKey: ["chat-rooms"],
  staleTime: 60_000,
  queryFn: async (): Promise<ChatRoom[]> => {
    const { data, error } = await supabase.from("chat_rooms").select("id,slug,name,description").order("name");
    if (error) throw new Error("Chat rooms could not be loaded.");
    return data;
  },
});

export function chatMessagesOptions(roomId: string, limit: number) {
  return queryOptions({
    queryKey: chatMessagesKey(roomId, limit),
    queryFn: async () => {
      const { data, error } = await supabase.from("chat_messages")
        .select("id,room_id,author_id,body,created_at,removed_at,removed_by")
        .eq("room_id", roomId).is("removed_at", null)
        .order("created_at", { ascending: false }).range(0, limit - 1);
      if (error) throw new Error("Messages could not be loaded.");
      return data.slice().reverse();
    },
  });
}

/** Private doorbell per room: content-free pings, so open pages update without leaking message text. */
export function useChatRoomRealtime(roomId: string, queryKey: readonly unknown[]) {
  const client = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; client.invalidateQueries({ queryKey: ["chat-messages", roomId] }); }, 250);
    };
    let subscribed = false;
    const channel = supabase.channel(`chat-room-${roomId}`, { config: { private: true } })
      .on("broadcast", { event: "message" }, refresh)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (subscribed) { refresh(); return; }
        subscribed = true;
        const state = client.getQueryState(queryKey);
        if (state && Date.now() - state.dataUpdatedAt > 10_000 && state.fetchStatus !== "fetching") refresh();
      });
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [client, roomId, queryKey]);
}
