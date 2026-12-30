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

export type ChatReplyTarget = { id: string; author_id: string; body: string };

/** Reply targets that are not among the loaded messages and so need their own lookup. */
export function missingReplyIds(messages: readonly { id: string; reply_to_id: string | null }[]): string[] {
  const loaded = new Set(messages.map((m) => m.id));
  return [...new Set(messages.flatMap((m) => (m.reply_to_id && !loaded.has(m.reply_to_id) ? [m.reply_to_id] : [])))];
}

export function chatMessagesOptions(roomId: string, limit: number) {
  return queryOptions({
    queryKey: chatMessagesKey(roomId, limit),
    queryFn: async () => {
      const { data, error } = await supabase.from("chat_messages")
        .select("id,room_id,author_id,body,created_at,edited_at,removed_at,removed_by,reply_to_id,attachments")
        .eq("room_id", roomId).is("removed_at", null)
        .order("created_at", { ascending: false }).range(0, limit - 1);
      if (error) throw new Error("Messages could not be loaded.");
      const targets = new Map<string, ChatReplyTarget>(data.map((m) => [m.id, { id: m.id, author_id: m.author_id, body: m.body }]));
      const missing = missingReplyIds(data);
      if (missing.length) {
        // Replies to messages older than the loaded page; removed ones stay missing and show as unavailable.
        const older = await supabase.from("chat_messages").select("id,author_id,body").eq("room_id", roomId).is("removed_at", null).in("id", missing);
        if (older.error) throw new Error("Messages could not be loaded.");
        for (const m of older.data) targets.set(m.id, m);
      }
      return data.slice().reverse().map((m) => ({ ...m, reply: m.reply_to_id ? targets.get(m.reply_to_id) ?? null : null }));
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

/** Who may open a channel or category: every member, or only this staff level and the ones above it. */
export type ChatStaffLevel = "member" | "staff" | "moderator" | "admin";
export const CHAT_STAFF_LEVELS: { value: ChatStaffLevel; label: string }[] = [
  { value: "member", label: "All members" },
  { value: "staff", label: "Staff, moderators and admins" },
  { value: "moderator", label: "Moderators and admins" },
  { value: "admin", label: "Admins only" },
];
const staffRank = (level: string) => Math.max(0, CHAT_STAFF_LEVELS.findIndex((l) => l.value === level));

export type ChatCategory = { id: string; name: string; position: number; minimum_role: ChatStaffLevel };
export type ChatChannel = ChatRoom & { category_id: string | null; parent_id: string | null; position: number; minimum_tier: string; vendor_id: string | null; minimum_role: ChatStaffLevel; kind: "text" | "voice" };

type LevelRoom = { minimum_role?: string; parent_id: string | null; category_id?: string | null };
/** The staff level a room really needs: the strictest of its own, its category's and, for a thread, its channel's. Mirrors can_access_chat_room. */
export function chatStaffLevel(room: LevelRoom, rooms: (LevelRoom & { id: string })[], categories: { id: string; minimum_role: string }[]): ChatStaffLevel {
  const own = (r: LevelRoom) => Math.max(staffRank(r.minimum_role ?? "member"), staffRank(categories.find((c) => c.id === r.category_id)?.minimum_role ?? "member"));
  const parent = room.parent_id ? rooms.find((r) => r.id === room.parent_id) : undefined;
  return CHAT_STAFF_LEVELS[Math.max(own(room), parent ? own(parent) : 0)]!.value;
}

/** A room shows a lock when it is not open to every member: it, or the channel its thread sits in, needs a higher tier. */
export function isChatRoomLocked(room: Pick<ChatChannel, "minimum_tier" | "parent_id"> & LevelRoom, rooms: (Pick<ChatChannel, "id" | "minimum_tier" | "parent_id"> & LevelRoom)[], categories: { id: string; minimum_role: string }[] = []): boolean {
  if (chatStaffLevel(room, rooms, categories) !== "member") return true;
  if (room.minimum_tier !== "disciple") return true;
  const parent = room.parent_id ? rooms.find((r) => r.id === room.parent_id) : undefined;
  return parent ? parent.minimum_tier !== "disciple" : false;
}

export const chatTreeOptions = queryOptions({
  queryKey: ["chat-rooms", "tree"],
  staleTime: 30_000,
  queryFn: async (): Promise<{ categories: ChatCategory[]; rooms: ChatChannel[] }> => {
    const [cats, rooms] = await Promise.all([
      supabase.from("chat_categories").select("id,name,position,minimum_role").order("position").order("created_at"),
      supabase.from("chat_rooms").select("id,slug,name,description,category_id,parent_id,position,minimum_tier,vendor_id,minimum_role,kind").order("position").order("created_at"),
    ]);
    if (cats.error || rooms.error) throw new Error("Chat rooms could not be loaded.");
    return { categories: cats.data, rooms: rooms.data.map((room) => ({ ...room, kind: room.kind === "voice" ? "voice" as const : "text" as const })) };
  },
});

export function chatRoomSlug(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "room";
  return `${base}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The chat room an admin linked to a vendor's shop, when the member is allowed into it. */
export const vendorChatRoomOptions = (vendorId: string) => queryOptions({
  queryKey: ["chat-rooms", "vendor", vendorId],
  staleTime: 60_000,
  queryFn: async (): Promise<{ id: string; name: string } | null> => {
    const { data, error } = await supabase.from("chat_rooms").select("id,name").eq("vendor_id", vendorId).maybeSingle();
    if (error) return null;
    return data;
  },
});

/** Vendor names for the admin's "Vendor shop" choice on a channel. */
export const chatVendorChoicesOptions = queryOptions({
  queryKey: ["chat-rooms", "vendor-choices"],
  staleTime: 60_000,
  queryFn: async (): Promise<{ id: string; name: string }[]> => {
    const { data, error } = await supabase.from("vendors").select("id,name").order("name");
    if (error) throw new Error("Vendors could not be loaded.");
    return data;
  },
});
