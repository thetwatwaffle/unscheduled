import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MatrixClient } from "matrix-js-sdk";
import { ArrowLeft, Lock, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountFrame } from "@/components/account-frame";
import { MemberAvatar, type MemberProfile } from "@/components/member-profiles";
import { useAccountSession } from "@/components/account-session";
import { memberProfilesOptions } from "@/lib/member-profile-queries";
import { privateChatsOptions, type PrivateChat } from "@/lib/private-chat-queries";
import { getChatSession, resolveChatIdentity } from "@/lib/chat-matrix.functions";
import { supabase } from "@/integrations/supabase/client";
import { ChatKeyExport } from "@/components/chat-key-export";

export const Route = createFileRoute("/_authenticated/messages")({
  validateSearch: (search: Record<string, unknown>): { member?: string } => {
    const member = typeof search["member"] === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search["member"]) ? search["member"] : undefined;
    return member ? { member } : {};
  },
  head: () => ({ meta: [
    { title: "Private messages — The Reference Standard" }, { name: "description", content: "Encrypted one-to-one messages between TRS members." },
    { property: "og:title", content: "TRS private messages" }, { property: "og:description", content: "Encrypted member-to-member messaging." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(memberProfilesOptions),
    context.queryClient.ensureQueryData(privateChatsOptions),
  ]),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Private messages could not be loaded. Please refresh.</p></AccountFrame>,
  component: MessagesPage,
});

function MessagesPage() {
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const { data: chats, refetch } = useSuspenseQuery(privateChatsOptions);
  const me = useAccountSession()?.id ?? "";
  const [client, setClient] = useState<MatrixClient | null>(null);
  const [status, setStatus] = useState("Connecting to your chat…");
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { member: requestedMemberId } = Route.useSearch();
  const autoStartedFor = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let started: MatrixClient | null = null;
    (async () => {
      try {
        const deviceKey = `trs-chat-device:${me}`;
        const existingDevice = localStorage.getItem(deviceKey);
        const deviceId = existingDevice ?? crypto.randomUUID();
        if (!existingDevice) localStorage.setItem(deviceKey, deviceId);
        const session = await getChatSession({ data: { deviceId } });
        if (cancelled) return;
        const mod = await import("@/lib/chat-e2ee");
        started = await mod.startChatClient(session);
        if (cancelled) { started.stopClient(); return; }
        setClient(started);
        setStatus("");
      } catch (cause) {
        console.error("[chat] browser client initialization failed", cause);
        if (!cancelled) { setStatus(""); setError(cause instanceof Error ? cause.message : "Chat could not start."); }
      }
    })();
    return () => { cancelled = true; try { started?.stopClient(); } catch { /* already stopped */ } };
  }, [me]);

  const byId = useMemo(() => new Map(profiles.map((p) => [p.user_id, p])), [profiles]);
  const partners = useMemo(() => new Map(chats.map((c) => [c.id, c.member_a === me ? c.member_b : c.member_a])), [chats, me]);
  const taken = useMemo(() => new Set(chats.map((c) => partners.get(c.id)).filter((id): id is string => Boolean(id))), [chats, partners]);
  const open = chats.find((c) => c.id === openId) ?? null;

  async function startConversation(member: MemberProfile) {
    const existing = chats.find((c) => partners.get(c.id) === member.user_id);
    if (existing) { setOpenId(existing.id); setPicking(false); return; }
    if (!client) { setError("Chat is still connecting. Please wait a moment."); return; }
    setBusy(true); setError("");
    try {
      const { matrixUserId } = await resolveChatIdentity({ data: { memberId: member.user_id } });
      const mod = await import("@/lib/chat-e2ee");
      const roomId = await mod.createPrivateRoom(client, matrixUserId);
      const { error: dbError } = await supabase.from("private_chats").insert({ room_id: roomId, member_a: me, member_b: member.user_id });
      if (dbError) { setError("The conversation could not be saved."); return; }
      const fresh = await refetch();
      const saved = fresh.data?.find((c) => c.room_id === roomId);
      if (saved) setOpenId(saved.id);
      setPicking(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The conversation could not be started.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!requestedMemberId || requestedMemberId === me) return;
    const member = profiles.find((profile) => profile.user_id === requestedMemberId);
    if (!member) { setError("That member could not be found."); return; }
    const existing = chats.find((chat) => partners.get(chat.id) === member.user_id);
    if (existing) { setOpenId(existing.id); setPicking(false); return; }
    if (!client || autoStartedFor.current === requestedMemberId) return;
    autoStartedFor.current = requestedMemberId;
    void startConversation(member);
  }, [requestedMemberId, client, profiles, chats, partners, me]);

  return <AccountFrame signedIn>
    <div className="mx-auto flex max-w-6xl gap-6 px-5 py-8 md:px-6">
      <aside className={`w-full shrink-0 md:w-72 ${open || picking ? "hidden md:block" : "block"}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-mono text-xs uppercase text-muted-foreground">Private messages</h2>
          <Button variant="ghost" size="sm" disabled={!client} onClick={() => { setPicking(true); setOpenId(null); }}><Plus aria-hidden />New</Button>
        </div>
        {status ? <p className="mt-3 text-sm text-muted-foreground">{status}</p> : null}
        {error ? <p role="alert" className="mt-3 text-xs text-destructive">{error}</p> : null}
        <ul className="chat-people mt-3 flex flex-col gap-2">
          {chats.map((chat) => {
            const partner = byId.get(partners.get(chat.id) ?? "");
            return <li key={chat.id}>
              <Button variant={openId === chat.id ? "secondary" : "ghost"} className="w-full justify-start gap-3 text-left" onClick={() => { setOpenId(chat.id); setPicking(false); }}>
                {partner ? <MemberAvatar profile={partner} /> : <span className="h-16 w-16 shrink-0 rounded-full border border-border bg-muted" />}
                <span className="min-w-0 break-words">{partner?.display_name ?? "Member"}</span>
              </Button>
            </li>;
          })}
          {!chats.length && !status ? <li className="text-sm text-muted-foreground">No private conversations yet.</li> : null}
        </ul>
        <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground"><Lock aria-hidden />Private messages are encrypted end to end. Your chat keys live in this browser, so clearing its data can make older messages unreadable.</p>
        <ChatKeyExport client={client} />
      </aside>
      <main className={`min-w-0 flex-1 ${open || picking ? "block" : "hidden md:block"}`}>
        <Button variant="ghost" size="sm" className="mb-3 md:hidden" onClick={() => { setOpenId(null); setPicking(false); }}><ArrowLeft aria-hidden />Conversations</Button>
        {picking ? <MemberPicker profiles={profiles.filter((p) => p.user_id !== me)} taken={taken} busy={busy} onStart={startConversation} /> : null}
        {open && client ? <Conversation key={open.id} client={client} chat={open} byId={byId} me={me} /> : null}
        {!picking && !open && client ? <p className="text-sm text-muted-foreground">{busy && requestedMemberId ? "Opening your private conversation…" : "Pick a conversation, or start a new one."}</p> : null}
      </main>
    </div>
  </AccountFrame>;
}

function MemberPicker({ profiles, taken, busy, onStart }: { profiles: MemberProfile[]; taken: Set<string>; busy: boolean; onStart: (member: MemberProfile) => void }) {
  return <section className="rounded-lg border border-border bg-card p-5">
    <h2 className="font-display text-2xl font-semibold">Start a private message</h2>
    <p className="mt-1 text-sm text-muted-foreground">Encrypted end to end — only you and the other member can read it.</p>
    <ul className="chat-people mt-4 flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1">
      {profiles.map((member) => <li key={member.user_id}>
        <Button variant="outline" className="w-full justify-start gap-3 text-left" disabled={busy} onClick={() => onStart(member)}>
          <MemberAvatar profile={member} />
          <span className="min-w-0 break-words">{member.display_name}</span>
          {taken.has(member.user_id) ? <span className="ml-auto font-mono text-xs text-muted-foreground">Open</span> : null}
        </Button>
      </li>)}
      {!profiles.length ? <li className="text-sm text-muted-foreground">No other members yet.</li> : null}
    </ul>
  </section>;
}

function Conversation({ client, chat, byId, me }: { client: MatrixClient; chat: PrivateChat; byId: Map<string, MemberProfile>; me: string }) {
  const [messages, setMessages] = useState<{ id: string; sender: string; body: string; timestamp: number }[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const partner = byId.get(chat.member_a === me ? chat.member_b : chat.member_a);

  useEffect(() => {
    let active = true;
    let stop: (() => void) | null = null;
    (async () => {
      const mod = await import("@/lib/chat-e2ee");
      try { await client.joinRoom(chat.room_id); } catch { /* already in the conversation */ }
      if (!active) return;
      const refresh = () => { if (active) setMessages(mod.roomMessages(client, chat.room_id)); };
      stop = mod.watchRoom(client, chat.room_id, refresh);
      refresh();
    })();
    return () => { active = false; stop?.(); };
  }, [client, chat.room_id]);

  async function send() {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true); setError("");
    try {
      const mod = await import("@/lib/chat-e2ee");
      await mod.sendPrivateMessage(client, chat.room_id, text);
      setBody("");
    } catch { setError("The message could not be sent."); }
    finally { setBusy(false); }
  }

  return <section className="chat-panel flex h-[70vh] flex-col rounded-lg border border-border bg-card">
    <header className="flex items-center gap-3 border-b border-border px-5 py-4">
      {partner ? <MemberAvatar profile={partner} /> : null}
      <div className="min-w-0">
        <h1 className="font-display text-xl font-semibold">{partner?.display_name ?? "Private conversation"}</h1>
        <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock aria-hidden />Encrypted end to end</p>
      </div>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {!messages.length ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}
      <ul className="flex flex-col gap-4">
        {messages.map((message) => <li key={message.id || `${message.timestamp}-${message.sender}`} className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-3 text-sm">
              <span className="font-medium break-words">{message.sender === (client.getUserId() ?? "") ? "You" : (partner?.display_name ?? "Member")}</span>
              <span className="font-mono text-xs text-muted-foreground">{new Date(message.timestamp).toLocaleString()}</span>
            </p>
            <p className="mt-1 break-words whitespace-pre-wrap">{message.body}</p>
          </div>
        </li>)}
      </ul>
    </div>
    <div className="border-t border-border px-5 py-4">
      {error ? <p role="alert" className="mb-2 text-xs text-destructive">{error}</p> : null}
      <div className="flex items-end gap-2">
        <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={2} aria-label={`Encrypted message to ${partner?.display_name ?? "member"}`} placeholder="Encrypted message"
          className="min-w-0 flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <Button onClick={send} disabled={busy || !body.trim()}><Send aria-hidden />Send</Button>
      </div>
    </div>
  </section>;
}
