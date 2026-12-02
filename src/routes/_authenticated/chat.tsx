import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, MessageSquare, Send, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountFrame } from "@/components/account-frame";
import { MemberAvatar, type MemberProfile } from "@/components/member-profiles";
import { useAccountSession } from "@/components/account-session";
import { myAccountOptions } from "@/lib/account-queries";
import { memberProfilesOptions } from "@/lib/member-profile-queries";
import { CHAT_PAGE_SIZE, chatMessagesOptions, chatRoomsOptions, useChatRoomRealtime, type ChatRoom } from "@/lib/chat-queries";
import { removeChatMessage, sendChatMessage } from "@/lib/chat.functions";
import { MAX_CHAT_BODY } from "@/lib/chat-schema";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [
    { title: "Chat — The Reference Standard" }, { name: "description", content: "Members-only community chat rooms for TRS." },
    { property: "og:title", content: "TRS Chat" }, { property: "og:description", content: "Talk with other TRS members." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(chatRoomsOptions),
    context.queryClient.ensureQueryData(memberProfilesOptions),
    context.queryClient.ensureQueryData(myAccountOptions),
  ]),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Chat could not be loaded. Please refresh.</p></AccountFrame>,
  component: ChatPage,
});

function ChatPage() {
  const { data: rooms } = useSuspenseQuery(chatRoomsOptions);
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const { data: me } = useSuspenseQuery(myAccountOptions);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openRoom, setOpenRoom] = useState(false);
  const room = rooms.find((r) => r.id === selectedId) ?? rooms[0];

  return <AccountFrame signedIn>
    <div className="mx-auto flex max-w-6xl gap-6 px-5 py-8 md:px-6">
      <aside className={`w-full shrink-0 md:w-60 ${openRoom ? "hidden md:block" : "block"}`}>
        <h2 className="font-mono text-xs uppercase text-muted-foreground">Rooms</h2>
        <ul className="chat-people mt-3 flex flex-col gap-2">
          {rooms.map((r) => <li key={r.id}>
            <Button variant={room?.id === r.id ? "secondary" : "ghost"} className="w-full justify-start text-left" onClick={() => { setSelectedId(r.id); setOpenRoom(true); }}>
              <MessageSquare aria-hidden /><span className="min-w-0 break-words">{r.name}</span>
            </Button>
          </li>)}
        </ul>
        <p className="mt-6 text-xs text-muted-foreground">Community rooms are visible to every signed-in member. Admins and mods can remove messages.</p>
      </aside>
      <main className={`min-w-0 flex-1 ${openRoom ? "block" : "hidden md:block"}`}>
        <Button variant="ghost" size="sm" className="mb-3 md:hidden" onClick={() => setOpenRoom(false)}><ArrowLeft aria-hidden />Rooms</Button>
        {room ? <RoomView key={room.id} room={room} profiles={profiles} me={me} /> : <p className="text-muted-foreground">No rooms yet.</p>}
      </main>
    </div>
  </AccountFrame>;
}

function RoomView({ room, profiles, me }: { room: ChatRoom; profiles: MemberProfile[]; me: { level: string; canModerate: boolean } }) {
  const [limit, setLimit] = useState(CHAT_PAGE_SIZE);
  const options = useMemo(() => chatMessagesOptions(room.id, limit), [room.id, limit]);
  const { data: messages } = useSuspenseQuery(options);
  useChatRoomRealtime(room.id, options.queryKey);
  const myId = useAccountSession()?.id ?? "";
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bottom = useRef<HTMLDivElement | null>(null);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const byId = useMemo(() => new Map(profiles.map((p) => [p.user_id, p])), [profiles]);
  const canModerate = me.level === "admin" || me.level === "moderator";

  async function send() {
    const trimmed = body.trim();
    if (!trimmed || busy) return;
    setBusy(true); setError("");
    try {
      const result = await sendChatMessage({ data: { roomId: room.id, body: trimmed } });
      if (!result.success) { setError(result.message || "Your message could not be sent."); return; }
      setBody("");
    } catch { setError("Your message could not be sent."); }
    finally { setBusy(false); }
  }

  async function remove(messageId: string) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const result = await removeChatMessage({ data: { messageId } });
      if (!result.success) setError(result.message || "The message could not be removed.");
    } catch { setError("The message could not be removed."); }
    finally { setBusy(false); }
  }

  return <section className="chat-panel flex h-[70vh] flex-col rounded-lg border border-border bg-card">
    <header className="border-b border-border px-5 py-4">
      <h1 className="font-display text-2xl font-semibold">{room.name}</h1>
      {room.description ? <p className="mt-1 text-sm text-muted-foreground">{room.description}</p> : null}
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {!messages.length ? <p className="text-sm text-muted-foreground">No messages yet. Say hello.</p> : null}
      {messages.length >= limit ? <div className="mb-4"><Button variant="outline" size="sm" onClick={() => setLimit((l) => l + CHAT_PAGE_SIZE)}>Load older</Button></div> : null}
      <ul className="flex flex-col gap-5">
        {messages.map((message) => {
          const author = byId.get(message.author_id);
          const removable = canModerate || message.author_id === myId;
          return <li key={message.id} className="flex items-start gap-3">
            {author ? <MemberAvatar profile={author} /> : <div className="h-16 w-16 shrink-0 rounded-full border border-border bg-muted" />}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-3 text-sm">
                <span className="font-medium break-words">{author?.display_name ?? "Member"}</span>
                <span className="font-mono text-xs text-muted-foreground">{new Date(message.created_at).toLocaleString()}</span>
                {removable ? <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" disabled={busy} onClick={() => remove(message.id)} aria-label="Remove message"><Trash2 aria-hidden />Remove</Button> : null}
              </p>
              <p className="mt-1 break-words whitespace-pre-wrap">{message.body}</p>
            </div>
          </li>;
        })}
      </ul>
      <div ref={bottom} />
    </div>
    <div className="border-t border-border px-5 py-4">
      {error ? <p role="alert" className="mb-2 text-xs text-destructive">{error}</p> : null}
      <div className="flex items-end gap-2">
        <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={2} maxLength={MAX_CHAT_BODY}
          aria-label={`Message to ${room.name}`} placeholder={`Message ${room.name}`}
          className="min-w-0 flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <Button onClick={send} disabled={busy || !body.trim()}><Send aria-hidden />Send</Button>
      </div>
      <p className="mt-2 font-mono text-xs text-muted-foreground">{body.length}/{MAX_CHAT_BODY}</p>
    </div>
  </section>;
}
