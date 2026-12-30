import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, ChevronRight, CornerDownRight, Eraser, FolderPlus, Hash, ImagePlus, Loader2, Lock, Pencil, Plus, Reply, Send, Smile, Store, Trash2, UserRound, Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AccountFrame } from "@/components/account-frame";
import { toast } from "sonner";
import { ChatBody } from "@/components/chat-body";
import { ChatAttachments } from "@/components/chat-attachments";
import { ChatEmojiPicker } from "@/components/chat-emoji";
import { chatEmojiMap, chatEmojisOptions } from "@/lib/chat-emoji-queries";
import { chatImageProblem, MAX_CHAT_IMAGES, prepareChatImage, takeChatImages } from "@/lib/chat-uploads";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { chatPlainText } from "@/lib/chat-format";
import { applyMention, decodeMentions, encodeMentions, mentionMatches, mentionQuery, mentionsMember } from "@/lib/chat-mentions";
import { ChatHelp } from "@/components/chat-help";
import { MemberBadges } from "@/components/member-badges";
import { type MemberProfile } from "@/components/member-profiles";
import { useAccountSession } from "@/components/account-session";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { memberProfilesOptions } from "@/lib/member-profile-queries";
import { CHAT_PAGE_SIZE, CHAT_STAFF_LEVELS, chatMessagesOptions, chatRoomSlug, chatTreeOptions, chatVendorChoicesOptions, isChatRoomLocked, useChatRoomRealtime, type ChatCategory, type ChatChannel, type ChatStaffLevel, type ChatReplyTarget } from "@/lib/chat-queries";
import { clearChatRoom, editChatMessage, removeChatMessage, sendChatMessage } from "@/lib/chat.functions";
import { MAX_CHAT_BODY } from "@/lib/chat-schema";
import { CHAT_FULL_HISTORY, isNearBottom } from "@/lib/chat-scroll";
import { chatFontSize, clampVoiceShare, DEFAULT_VOICE_SHARE, enterShouldSend, useChatPrefs } from "@/lib/chat-prefs";
import { chatVoicePresenceOptions, useSiteVoice, VoiceCallControls } from "@/components/voice/site-voice";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [
    { title: "Chat — The Reference Standard" }, { name: "description", content: "Members-only community chat rooms for TRS." },
    { property: "og:title", content: "TRS Chat" }, { property: "og:description", content: "Talk with other TRS members." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { room?: string } => {
    const room = search["room"];
    return typeof room === "string" && /^[0-9a-f-]{36}$/i.test(room) ? { room } : {};
  },
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(chatTreeOptions),
    context.queryClient.ensureQueryData(memberProfilesOptions),
    context.queryClient.ensureQueryData(myAccountOptions),
  ]),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-6xl px-5 py-16">Chat could not be loaded. Please refresh.</p></AccountFrame>,
  component: ChatPage,
});

type Editor =
  | { kind: "new-category" }
  | { kind: "new-channel"; categoryId: string | null }
  | { kind: "new-thread"; parent: ChatChannel }
  | { kind: "edit-category"; category: ChatCategory }
  | { kind: "edit-room"; room: ChatChannel };

function ChatPage() {
  const { data: tree } = useSuspenseQuery(chatTreeOptions);
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const { data: me } = useSuspenseQuery(myAccountOptions);
  const isAdmin = me.level === "admin";
  const linked = Route.useSearch().room;
  const linkedRoom = linked && tree.rooms.some((r) => r.id === linked) ? linked : null;
  const [selectedId, setSelectedId] = useState<string | null>(linkedRoom);
  const [openRoom, setOpenRoom] = useState(linkedRoom !== null);
  useEffect(() => { if (linkedRoom) { setSelectedId(linkedRoom); setOpenRoom(true); } }, [linkedRoom]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<Editor | null>(null);
  const room = tree.rooms.find((r) => r.id === selectedId) ?? tree.rooms.find((r) => !r.parent_id && r.kind === "text") ?? tree.rooms[0];
  const site = useSiteVoice();
  const hasVoice = tree.rooms.some((r) => r.kind === "voice");
  const { data: presence = {} } = useQuery({ ...chatVoicePresenceOptions, enabled: hasVoice });
  /** Who is in a voice channel: the live call when I am in it, otherwise the latest look the site took. */
  const inVoice = (id: string): string[] => site.voice.status === "on" && site.room?.id === id ? site.voice.people.map((p) => p.name) : presence[id] ?? [];
  const parent = room?.parent_id ? tree.rooms.find((r) => r.id === room.parent_id) : undefined;

  const groups = useMemo(() => {
    const channels = tree.rooms.filter((r) => !r.parent_id);
    const list: { category: ChatCategory | null; channels: ChatChannel[] }[] = tree.categories.map((c) => ({ category: c, channels: channels.filter((r) => r.category_id === c.id) }));
    const loose = channels.filter((r) => !r.category_id || !tree.categories.some((c) => c.id === r.category_id));
    if (loose.length) list.unshift({ category: null, channels: loose });
    return list;
  }, [tree]);

  function pick(id: string) { setSelectedId(id); setOpenRoom(true); }

  const adminIcon = "h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground";

  return <AccountFrame signedIn>
    <div className={`chat-discord mx-auto flex h-[calc(100dvh-9rem)] min-h-[420px] max-w-7xl overflow-hidden border-border md:my-4 md:rounded-lg md:border ${openRoom ? "chat-room-open" : ""}`}>
      <aside aria-label="Chat channels" className={`chat-room-list relative m-2 min-w-0 flex-1 shrink-0 flex-col overflow-hidden rounded-2xl border border-neon-pink bg-chat-surface md:flex md:w-72 md:flex-none ${openRoom ? "hidden" : "flex"}`}>
        <div className="relative flex items-center justify-between border-b border-neon-pink/40 px-4 py-4">
          <h2 className="truncate font-display text-xl font-bold text-primary md:text-lg">TRS Chat</h2>
          {isAdmin ? <Button variant="ghost" size="icon" className={adminIcon} aria-label="New category" title="New category" onClick={() => setEditor({ kind: "new-category" })}><FolderPlus aria-hidden /></Button> : null}
        </div>
        <nav className="relative min-h-0 flex-1 overflow-y-auto px-2 py-4">
          {groups.map(({ category, channels }) => {
            const key = category?.id ?? "none";
            const isCollapsed = collapsed[key];
            return <div key={key} className="mb-5">
              <div className="relative">
                <button type="button" className="flex min-h-9 w-full min-w-0 items-center justify-center gap-1.5 px-14 py-1 text-center text-[15px] font-bold text-muted-foreground hover:text-foreground md:text-sm"
                  aria-expanded={!isCollapsed} onClick={() => setCollapsed((c) => ({ ...c, [key]: !c[key] }))}>
                  {category && category.minimum_role !== "member" ? <Lock className="h-3 w-3 shrink-0" aria-label="Staff only" /> : null}
                  <span className="truncate underline underline-offset-4">{category?.name ?? "Uncategorized"}</span>
                  {isCollapsed ? <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                </button>
                {isAdmin ? <div className="absolute top-1/2 right-0 flex -translate-y-1/2">
                  {category ? <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" aria-label={`Edit category ${category.name}`} onClick={() => setEditor({ kind: "edit-category", category })}><Pencil className="h-3 w-3" aria-hidden /></Button> : null}
                  <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" aria-label={`New channel in ${category?.name ?? "Uncategorized"}`} onClick={() => setEditor({ kind: "new-channel", categoryId: category?.id ?? null })}><Plus className="h-3.5 w-3.5" aria-hidden /></Button>
                </div> : null}
              </div>
              {isCollapsed ? null : <ul className="mt-1 flex flex-col gap-0.5">
                {!channels.length ? <li className="px-3 py-1 text-sm text-muted-foreground">No channels yet.</li> : null}
                {channels.map((channel) => {
                  const threads = tree.rooms.filter((r) => r.parent_id === channel.id);
                  return <li key={channel.id}>
                    <RoomRow room={channel} locked={isChatRoomLocked(channel, tree.rooms, tree.categories)} active={room?.id === channel.id} onPick={pick} isAdmin={isAdmin}
                      onEdit={() => setEditor({ kind: "edit-room", room: channel })} {...(channel.kind === "voice" ? {} : { onAddThread: () => setEditor({ kind: "new-thread", parent: channel }) })} />
                    {channel.kind === "voice" && inVoice(channel.id).length ? <ul aria-label={`In ${channel.name}`} className="mb-1 ml-9 flex flex-col text-sm text-muted-foreground">
                      {inVoice(channel.id).map((name, i) => <li key={`${name}-${i}`} className="truncate py-0.5">{name}</li>)}
                    </ul> : null}
                    {threads.length ? <ul className="ml-5 flex flex-col gap-0.5 border-l border-border pl-1">
                      {threads.map((t) => <li key={t.id}><RoomRow room={t} thread locked={isChatRoomLocked(t, tree.rooms, tree.categories)} active={room?.id === t.id} onPick={pick} isAdmin={isAdmin} onEdit={() => setEditor({ kind: "edit-room", room: t })} /></li>)}
                    </ul> : null}
                  </li>;
                })}
              </ul>}
            </div>;
          })}
          {!groups.length ? <p className="px-2 text-sm text-muted-foreground">No channels yet.</p> : null}
        </nav>
        <div className="relative border-t border-neon-pink/40 p-2">
          <Link to="/chat-emojis" className="flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-primary/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"><Smile className="size-4" aria-hidden />Custom Emoji Upload List</Link>
        </div>
      </aside>
      <main className={`min-w-0 flex-1 flex-col md:flex ${openRoom ? "flex" : "hidden"}`}>
        {room ? <RoomView key={room.id} room={room} parent={parent} {...(room.kind === "voice" ? { voice: <VoicePanel room={room} here={inVoice(room.id)} /> } : {})} locked={isChatRoomLocked(room, tree.rooms, tree.categories)} profiles={profiles} canModerate={me.level === "admin" || me.level === "moderator"} onBack={() => setOpenRoom(false)} />
          : <p className="p-6 text-muted-foreground">No channels yet.</p>}
      </main>
    </div>
    {editor ? <EditorDialog editor={editor} onClose={() => setEditor(null)} onCreated={pick} /> : null}
  </AccountFrame>;
}

/** Discord-style channel mark: a # with a small padlock on its corner when the room is restricted. */
function ChannelMark({ locked, className = "h-5 w-5" }: { locked: boolean; className?: string }) {
  return <span className={`relative inline-flex shrink-0 ${className}`}>
    <Hash className="h-full w-full" aria-hidden />
    {locked ? <span className="absolute -top-1 -right-1.5 flex rounded-sm bg-chat-surface p-px"><Lock className="h-2.5 w-2.5" strokeWidth={3} aria-hidden /><span className="sr-only">Restricted room: </span></span> : null}
  </span>;
}

function RoomRow({ room, active, locked, thread = false, isAdmin, onPick, onEdit, onAddThread }: {
  room: ChatChannel; active: boolean; locked: boolean; thread?: boolean; isAdmin: boolean; onPick: (id: string) => void; onEdit: () => void; onAddThread?: () => void;
}) {
  return <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-md ${active ? "bg-primary/25 text-foreground" : "text-muted-foreground hover:bg-primary/10 hover:text-foreground"}`}>
    <button type="button" onClick={() => onPick(room.id)} aria-current={active ? "page" : undefined}
      className={`flex min-h-11 min-w-0 items-center gap-3 px-2 py-2 text-left text-[17px] md:min-h-9 md:gap-2 md:py-1.5 md:text-[15px] ${active ? "font-medium" : ""}`}>
      {thread ? <CornerDownRight className="h-4 w-4 shrink-0 opacity-70" aria-hidden /> : room.kind === "voice" ? <><Volume2 className="h-5 w-5 shrink-0 opacity-80 md:h-4 md:w-4" aria-hidden /><span className="sr-only">Voice channel{locked ? ", restricted" : ""}: </span></> : <ChannelMark locked={locked} className="h-5 w-5 opacity-80 md:h-4 md:w-4" />}
      <span className="truncate">{room.name}</span>
      {(thread || room.kind === "voice") && locked ? <Lock className="h-3 w-3 shrink-0 opacity-70" aria-label="Restricted" /> : null}
    </button>
    {isAdmin ? <div className="flex pr-1">
      {onAddThread ? <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`New thread in ${room.name}`} onClick={onAddThread}><Plus className="h-3.5 w-3.5" aria-hidden /></Button> : null}
      <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Edit ${room.name}`} onClick={onEdit}><Pencil className="h-3 w-3" aria-hidden /></Button>
    </div> : null}
  </div>;
}

function EditorDialog({ editor, onClose, onCreated }: { editor: Editor; onClose: () => void; onCreated: (id: string) => void }) {
  const client = useQueryClient();
  const myId = useAccountSession()?.id ?? "";
  const initial = editor.kind === "edit-category" ? editor.category.name : editor.kind === "edit-room" ? editor.room.name : "";
  const [name, setName] = useState(initial);
  const [description, setDescription] = useState(editor.kind === "edit-room" ? editor.room.description ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const isCategory = editor.kind === "new-category" || editor.kind === "edit-category";
  const isThread = editor.kind === "new-thread" || (editor.kind === "edit-room" && !!editor.room.parent_id);
  const [voiceKind, setVoiceKind] = useState(editor.kind === "edit-room" && editor.room.kind === "voice");
  const canLinkVendor = !isCategory && !isThread && !voiceKind;
  const [vendorId, setVendorId] = useState(editor.kind === "edit-room" ? editor.room.vendor_id ?? "" : "");
  const { data: vendors = [] } = useQuery({ ...chatVendorChoicesOptions, enabled: canLinkVendor });
  const [level, setLevel] = useState<ChatStaffLevel>(editor.kind === "edit-category" ? editor.category.minimum_role : editor.kind === "edit-room" ? editor.room.minimum_role : "member");
  const noun = isCategory ? "category" : isThread ? "thread" : "channel";
  const title = editor.kind.startsWith("new") ? `New ${noun}${editor.kind === "new-thread" ? ` in #${editor.parent.name}` : ""}` : `Edit ${noun}`;

  async function run(action: () => PromiseLike<{ error: unknown; data?: unknown }>) {
    setBusy(true); setError("");
    try {
      const { error: err, data } = await action();
      if (err) { setError((err as { code?: string }).code === "23505" && vendorId ? "That vendor's shop already has a chat room." : `The ${noun} could not be saved.`); return; }
      await client.invalidateQueries({ queryKey: ["chat-rooms"] });
      const created = data as { id?: string } | null;
      if (created?.id && !isCategory) onCreated(created.id);
      onClose();
    } catch { setError(`The ${noun} could not be saved.`); }
    finally { setBusy(false); }
  }

  function save() {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) { setError("Give it a name."); return; }
    const desc = description.trim().slice(0, 200);
    switch (editor.kind) {
      case "new-category": return run(() => supabase.from("chat_categories").insert({ name: trimmed, minimum_role: level, position: Date.now() % 2_000_000_000 }));
      case "edit-category": return run(() => supabase.from("chat_categories").update({ name: trimmed, minimum_role: level }).eq("id", editor.category.id));
      case "new-channel": return run(() => supabase.from("chat_rooms").insert({ name: trimmed, description: desc, slug: chatRoomSlug(trimmed), category_id: editor.categoryId, kind: voiceKind ? "voice" : "text", vendor_id: voiceKind ? null : vendorId || null, minimum_role: level, created_by: myId, position: Date.now() % 2_000_000_000 }).select("id").single());
      case "new-thread": return run(() => supabase.from("chat_rooms").insert({ name: trimmed, description: desc, slug: chatRoomSlug(trimmed), parent_id: editor.parent.id, category_id: editor.parent.category_id, minimum_role: level, created_by: myId, position: Date.now() % 2_000_000_000 }).select("id").single());
      case "edit-room": return run(() => supabase.from("chat_rooms").update({ name: trimmed, description: desc, minimum_role: level, ...(canLinkVendor ? { vendor_id: vendorId || null } : {}) }).eq("id", editor.room.id));
    }
  }

  function remove() {
    if (editor.kind === "edit-category") return run(() => supabase.from("chat_categories").delete().eq("id", editor.category.id));
    if (editor.kind === "edit-room") return run(() => supabase.from("chat_rooms").delete().eq("id", editor.room.id));
    return undefined;
  }

  /** Deletes every message in this room; the room itself stays. The database refuses anyone but an admin. */
  async function clearMessages() {
    if (editor.kind !== "edit-room") return;
    setBusy(true); setError("");
    try {
      const result = await clearChatRoom({ data: { roomId: editor.room.id } });
      if (!result.success) { setError("The messages could not be cleared."); return; }
      await client.invalidateQueries({ queryKey: ["chat-messages", editor.room.id] });
      toast.success(result.removed === 1 ? "1 message cleared." : `${result.removed.toLocaleString("en-US")} messages cleared.`);
      onClose();
    } catch { setError("The messages could not be cleared."); }
    finally { setBusy(false); }
  }

  const deleteWarning = editor.kind === "edit-category"
    ? "Its channels move to Uncategorized and stay staff only if this category was. No messages are deleted."
    : isThread ? "This permanently deletes the thread and all of its messages." : "This permanently deletes the channel, its threads and all of their messages.";

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="text-sm">Name
          <Input className="mt-1" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {editor.kind === "new-channel" ? <div className="text-sm"><span id="chat-kind-label">Type</span>
          <Select value={voiceKind ? "voice" : "text"} onValueChange={(v) => setVoiceKind(v === "voice")}>
            <SelectTrigger aria-labelledby="chat-kind-label" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="text">Text channel</SelectItem><SelectItem value="voice">Voice channel</SelectItem></SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{voiceKind ? "Members talk here, with a camera or a shared screen if they choose. It has its own written chat under the voice window, and cannot be changed to text later." : "Members write messages here."}</p>
        </div> : null}
        {!isCategory ? <label className="text-sm">Description (optional)
          <Input className="mt-1" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </label> : null}
        {canLinkVendor ? <div className="text-sm"><span id="chat-vendor-label">Vendor shop (optional)</span>
          <Select value={vendorId || "none"} onValueChange={(v) => setVendorId(v === "none" ? "" : v)}>
            <SelectTrigger aria-labelledby="chat-vendor-label" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="none">No shop</SelectItem>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">That shop's page gets a link to this channel.</p>
        </div> : null}
        <div className="text-sm"><span id="chat-level-label">Who can open it</span>
          <Select value={level} onValueChange={(v) => setLevel(v as ChatStaffLevel)}>
            <SelectTrigger aria-labelledby="chat-level-label" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>{CHAT_STAFF_LEVELS.map((l) => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}</SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">{level === "member"
            ? (isCategory ? "Members see this category." : isThread ? "Members who can open the channel see this thread." : "Members see this channel, unless its category is staff only.")
            : `Hidden from everyone else${isCategory ? ", along with every channel inside it" : isThread ? "" : ", along with its threads"}.`}</p>
        </div>
        {editor.kind === "edit-room" ? <div className="flex flex-col items-start gap-2 border-t border-border pt-3">
          {confirmClear ? <p role="alert" className="text-sm text-destructive">This permanently deletes every message and picture in {editor.room.name}, for everyone. It cannot be undone. The {noun} itself stays{isThread ? "" : ", and its threads keep their messages"}.</p> : null}
          {confirmClear
            ? <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void clearMessages()}><Eraser aria-hidden />Yes, clear all messages</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmClear(false)}>Cancel</Button>
            </div>
            : <Button type="button" variant="outline" disabled={busy} onClick={() => { setConfirmClear(true); setConfirmDelete(false); }}><Eraser aria-hidden />Clear all messages</Button>}
        </div> : null}
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        {confirmDelete ? <p role="alert" className="text-sm text-destructive">{deleteWarning}</p> : null}
        <DialogFooter className="gap-2 sm:justify-between">
          {editor.kind.startsWith("edit") ? (confirmDelete
            ? <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()}><Trash2 aria-hidden />Yes, delete {noun}</Button>
            : <Button type="button" variant="outline" disabled={busy} onClick={() => { setConfirmDelete(true); setConfirmClear(false); }}><Trash2 aria-hidden />Delete</Button>) : <span />}
          <Button type="submit" disabled={busy}>{editor.kind.startsWith("new") ? `Create ${noun}` : "Save"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

/** A voice channel: who is in it, and the way in. The call itself lives above the page, so leaving this screen keeps it going. */
/** The voice part of a voice channel: the join button and who is here, or the call's buttons and captions. It sits above the channel's chat. */
function VoicePanel({ room, here }: { room: ChatChannel; here: string[] }) {
  const site = useSiteVoice();
  const mine = site.room?.id === room.id;
  const joined = mine && site.voice.status === "on";
  const joining = mine && site.voice.status === "joining";
  if (joined) return <VoiceCallControls voice={site.voice} />;
  return <>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button disabled={site.voice.status === "joining"} onClick={() => site.joinRoom({ id: room.id, name: room.name })}>{joining ? <Loader2 className="animate-spin" aria-hidden /> : <Volume2 aria-hidden />}{joining ? "Joining…" : "Join voice"}</Button>
      <h2 className="text-sm font-semibold">{here.length ? "In voice now" : "Nobody is in voice right now."}</h2>
    </div>
    {here.length ? <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label="In voice now">{here.map((name, i) => <li key={`${name}-${i}`} className="truncate">{name}</li>)}</ul> : null}
    {site.voice.status === "on" && !mine ? <p className="mt-2 text-xs text-muted-foreground">Joining here takes you out of {site.room?.name ?? "your other voice channel"}.</p> : null}
    <p className="mt-2 text-xs text-muted-foreground">Your microphone is on as soon as you join; your camera stays off unless you turn it on, and from a computer you can share one window or tab. Voice stays on while you use the rest of the site, until you leave.</p>
  </>;
}

/** The voice window above a voice channel's chat, with a bar under it the member drags (or moves with the arrow keys) to resize it. */
function VoiceWindow({ share, onResize, children }: { share: number; onResize: (share: number) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const shown = dragged ?? share;
  /** The share of the room the window would take if its bottom edge sat at this height on the screen. */
  function shareAt(y: number) {
    const el = box.current;
    const room = el?.parentElement;
    if (!el || !room || !room.clientHeight) return shown;
    return clampVoiceShare((y - el.getBoundingClientRect().top) / room.clientHeight * 100);
  }
  return <>
    <div ref={box} data-testid="voice-window" className="min-h-0 shrink-0 overflow-y-auto px-3 py-2 md:px-4" style={{ flexBasis: `${shown}%` }}>{children}</div>
    <div role="separator" tabIndex={0} aria-orientation="horizontal" aria-label="Resize the voice window" aria-valuenow={Math.round(shown)} aria-valuemin={0} aria-valuemax={100}
      className="flex h-5 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-border bg-background/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragged(shown); }}
      onPointerMove={(event) => { if (dragged !== null) setDragged(shareAt(event.clientY)); }}
      onPointerUp={() => { if (dragged !== null) onResize(dragged); setDragged(null); }}
      onPointerCancel={() => setDragged(null)}
      onDoubleClick={() => onResize(DEFAULT_VOICE_SHARE)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        onResize(clampVoiceShare(share + (event.key === "ArrowDown" ? 4 : -4)));
      }}>
      <span aria-hidden className="h-1 w-12 rounded-full bg-muted-foreground/60" />
    </div>
  </>;
}

/** A send failure whose wording is safe to show as it is. */
class SendProblem extends Error {}

/** Time alone for today's messages, date and time for older ones. */
function chatTime(time: Date) {
  const today = new Date().toDateString() === time.toDateString();
  return today ? time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : time.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

function SmallAvatar({ profile }: { profile: MemberProfile | undefined }) {
  return <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
    {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5 text-muted-foreground" aria-hidden />}
  </div>;
}

function RoomView({ room, parent, locked, profiles, canModerate, onBack, voice }: { room: ChatChannel; parent: ChatChannel | undefined; locked: boolean; profiles: MemberProfile[]; canModerate: boolean; onBack: () => void; voice?: ReactNode }) {
  const [limit, setLimit] = useState(CHAT_PAGE_SIZE);
  const options = useMemo(() => chatMessagesOptions(room.id, limit), [room.id, limit]);
  const { data: messages } = useSuspenseQuery(options);
  useChatRoomRealtime(room.id, options.queryKey);
  const myId = useAccountSession()?.id ?? "";
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useChatPrefs();
  const [replyTo, setReplyTo] = useState<ChatReplyTarget | null>(null);
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);
  const { data: emojiList = [] } = useQuery(chatEmojisOptions);
  const emojis = useMemo(() => chatEmojiMap(emojiList), [emojiList]);
  /** Pictures chosen for the next message; they are uploaded only when it is sent. */
  const [pictures, setPictures] = useState<{ id: string; file: File; preview: string }[]>([]);
  const picturesRef = useRef(pictures);
  picturesRef.current = pictures;
  const filePicker = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => { for (const picture of picturesRef.current) URL.revokeObjectURL(picture.preview); }, []);

  function addPictures(files: File[]) {
    if (!files.length) return;
    if (editing) { toast.error("Pictures can't be added while editing a message."); return; }
    const problems = new Set<string>();
    const fine = files.filter((file) => { const problem = chatImageProblem(file); if (problem) problems.add(problem); return !problem; });
    for (const problem of problems) toast.error(problem);
    const { accepted, leftOut } = takeChatImages(picturesRef.current.length, fine);
    if (leftOut) toast.error(`A message can carry up to ${MAX_CHAT_IMAGES} pictures. The first ${MAX_CHAT_IMAGES} were kept.`);
    if (accepted.length) setPictures((current) => [...current, ...accepted.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }))]);
  }
  function dropPicture(id: string) {
    setPictures((current) => current.filter((picture) => { if (picture.id === id) URL.revokeObjectURL(picture.preview); return picture.id !== id; }));
  }
  /** Puts text where the cursor is without reopening the phone keyboard. */
  function insertAtCursor(text: string) {
    const el = input.current;
    const from = el?.selectionStart ?? caret, to = el?.selectionEnd ?? from;
    if (body.length - (to - from) + text.length > MAX_CHAT_BODY) return;
    const at = from + text.length;
    setBody(body.slice(0, from) + text + body.slice(to)); setCaret(at);
    setTimeout(() => { input.current?.setSelectionRange(at, at); }, 0);
  }
  const input = useRef<HTMLTextAreaElement | null>(null);
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionClosedAt, setMentionClosedAt] = useState<number | null>(null);

  useEffect(() => { setReplyTo(null); setEditing(null); }, [room.id]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  /** True while the reader follows the newest message; a room opens that way. */
  const following = useRef(true);
  /** What to do once an older page arrives: jump to the start, or stay on the message being read. */
  const afterLoad = useRef<{ limit: number; fromBottom: number | null } | null>(null);

  function goToNewest() {
    const el = scroller.current;
    afterLoad.current = null; following.current = true;
    if (el) el.scrollTop = el.scrollHeight;
  }
  function loadOlder(nextLimit: number, toStart: boolean) {
    const el = scroller.current;
    following.current = false;
    afterLoad.current = { limit: nextLimit, fromBottom: toStart || !el ? null : el.scrollHeight - el.scrollTop };
    // A transition keeps the room on screen while the older messages load.
    startTransition(() => setLimit(nextLimit));
  }
  function goToStart() {
    if (messages.length >= limit && limit < CHAT_FULL_HISTORY) { loadOlder(CHAT_FULL_HISTORY, true); return; }
    afterLoad.current = null; following.current = false;
    if (scroller.current) scroller.current.scrollTop = 0;
  }

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const pending = afterLoad.current;
    if (pending && pending.limit === limit) {
      afterLoad.current = null;
      el.scrollTop = pending.fromBottom === null ? 0 : el.scrollHeight - pending.fromBottom;
    } else if (following.current) el.scrollTop = el.scrollHeight;
  }, [messages, limit]);

  // Pictures, the text size setting and the phone keyboard change the height after the room opens.
  useEffect(() => {
    const el = scroller.current, inner = content.current;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { if (following.current && !afterLoad.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el); observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const byId = useMemo(() => new Map(profiles.map((p) => [p.user_id, p])), [profiles]);
  const nameOf = (id: string) => byId.get(id)?.display_name;
  const mention = useMemo(() => mentionQuery(body, caret), [body, caret]);
  const mentionList = useMemo(() => (mention && mention.start !== mentionClosedAt ? mentionMatches(mention.query, profiles) : []), [mention, mentionClosedAt, profiles]);
  const mentionPick = mentionList[Math.min(mentionIndex, mentionList.length - 1)];
  useEffect(() => { setMentionIndex(0); }, [mention?.query]);

  function pickMention(name: string) {
    if (!mention) return;
    const next = applyMention(body, mention.start, caret, name);
    setBody(next.text); setCaret(next.caret);
    setTimeout(() => { input.current?.focus(); input.current?.setSelectionRange(next.caret, next.caret); }, 0);
  }

  async function send() {
    const trimmed = encodeMentions(body.trim(), profiles);
    const sending = editing ? [] : pictures;
    if ((!trimmed && !sending.length) || busy) return;
    setBusy(true); setError("");
    const uploaded: string[] = [];
    try {
      if (editing) {
        const result = await editChatMessage({ data: { messageId: editing.id, body: trimmed } });
        if (!result.success) { setError(result.message || "Your message could not be edited."); return; }
        setBody(editing.draft); setEditing(null);
      } else {
        if (sending.length) {
          // Every picture goes up at the same time; any that made it are taken back down if the message fails.
          const results = await Promise.allSettled(sending.map(async ({ file }) => {
            const ready = await prepareChatImage(file);
            const path = `${myId}/${crypto.randomUUID()}.${ready.extension}`;
            const { error: failed } = await supabase.storage.from("chat-images").upload(path, ready.blob, { cacheControl: "31536000", contentType: ready.type });
            if (failed) throw new Error("upload");
            uploaded.push(path);
            return path;
          }));
          if (results.some((result) => result.status === "rejected")) throw new SendProblem("A picture could not be uploaded. Your message was not sent.");
        }
        const attachments = [...uploaded];
        const result = await sendChatMessage({ data: { roomId: room.id, body: trimmed, ...(replyTo ? { replyToId: replyTo.id } : {}), ...(attachments.length ? { attachments } : {}) } });
        if (!result.success) throw new SendProblem(result.message || "Your message could not be sent.");
        uploaded.length = 0;
        for (const picture of sending) URL.revokeObjectURL(picture.preview);
        setPictures([]); setBody(""); setReplyTo(null); following.current = true;
      }
      await queryClient.invalidateQueries({ queryKey: ["chat-messages", room.id] });
    } catch (problem) {
      if (uploaded.length) void supabase.storage.from("chat-images").remove(uploaded);
      setError(editing ? "Your message could not be edited." : problem instanceof SendProblem ? problem.message : "Your message could not be sent.");
    }
    finally { setBusy(false); }
  }

  /** Puts one of the member's own messages into the box; what they were typing comes back afterwards. */
  function startEdit(message: { id: string; body: string }) {
    setEditing((current) => ({ id: message.id, draft: current ? current.draft : body }));
    setReplyTo(null); setError(""); setBody(decodeMentions(message.body, nameOf));
    setTimeout(() => input.current?.focus(), 0);
  }

  function cancelEdit() {
    if (!editing) return;
    setBody(editing.draft); setEditing(null); setError("");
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

  /** A vendor channel and its threads link back to that vendor's shop. */
  const shopId = room.vendor_id ?? parent?.vendor_id ?? null;
  return <section className="flex min-h-0 flex-1 flex-col bg-chat-surface">
    <header className={cn("min-h-14 items-center gap-1.5 border-b border-border px-2 py-1.5 md:px-4", shopId ? "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" : "flex")}>
      <div className="flex min-w-0 items-center gap-1.5">
        <Button variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label="Show channels" onClick={onBack}><ArrowLeft aria-hidden /></Button>
        {room.kind === "voice" ? <Volume2 className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden /> : <ChannelMark locked={locked} className="h-5 w-5 shrink-0 text-muted-foreground" />}
        <div className="min-w-0">
          <h1 className="truncate text-[17px] leading-tight font-bold">{parent ? <span className="text-muted-foreground">{parent.name} › </span> : null}{room.name}</h1>
          {room.description ? <p className="truncate text-[13px] leading-tight text-muted-foreground">{room.description}</p> : null}
        </div>
      </div>
      {shopId ? <Link to="/market/$vendorId" params={{ vendorId: shopId }} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary px-3 font-mono text-xs font-semibold uppercase tracking-wider text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"><Store className="h-4 w-4" aria-hidden />Store</Link> : null}
      <div className={shopId ? "flex justify-end" : "contents"}><ChatHelp prefs={prefs} onChange={setPrefs} /></div>
    </header>
    {voice ? <VoiceWindow share={prefs.voiceShare} onResize={(voiceShare) => setPrefs({ voiceShare })}>{voice}</VoiceWindow> : null}
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div className="absolute top-2 right-3 z-10 flex gap-1.5 md:right-5">
      <Button variant="secondary" size="icon" className="size-9 rounded-full border border-border shadow-md" aria-label="Go to the first message" onClick={goToStart}><ArrowUp aria-hidden /></Button>
      <Button variant="secondary" size="icon" className="size-9 rounded-full border border-border shadow-md" aria-label="Go to the newest message" onClick={goToNewest}><ArrowDown aria-hidden /></Button>
    </div>
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pt-1 pb-4" onScroll={(event) => { const el = event.currentTarget; following.current = isNearBottom(el.scrollTop, el.scrollHeight, el.clientHeight); }}>
      <div ref={content}>
      {messages.length >= limit ? <div className="px-4 pb-3"><Button variant="outline" size="sm" onClick={() => loadOlder(limit + CHAT_PAGE_SIZE, false)}>Load older</Button></div> : null}
      {!messages.length ? <div className="px-4 py-6"><p className="font-display text-xl font-semibold">Welcome to #{room.name}</p><p className="text-sm text-muted-foreground">No messages yet. Say hello.</p></div> : null}
      <ul style={{ fontSize: `${chatFontSize(prefs.fontStep)}px` }}>
        {messages.map((message, i) => {
          const prev = messages[i - 1];
          const grouped = !message.reply_to_id && !!prev && prev.author_id === message.author_id && new Date(message.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
          const author = byId.get(message.author_id);
          const removable = canModerate || message.author_id === myId;
          const mine = message.author_id === myId;
          const time = new Date(message.created_at);
          const replyAuthor = message.reply ? byId.get(message.reply.author_id) : undefined;
          return <ContextMenu key={message.id}>
            <ContextMenuTrigger asChild>
          <li id={`chat-msg-${message.id}`} className={`group grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-x-3 px-3 hover:bg-accent/30 md:px-4 ${grouped ? "" : "mt-[1.0625rem]"} ${editing?.id === message.id ? "bg-accent/40" : mentionsMember(message.body, myId) ? "bg-primary/10 shadow-[inset_2px_0_0_var(--primary)]" : ""}`}>
            {message.reply_to_id ? <div className="col-span-3 mb-0.5 grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 text-[0.8125em] leading-[1.4] text-muted-foreground">
              <span className="relative" aria-hidden><span className="absolute top-1/2 right-0 -bottom-1 left-1/2 rounded-tl-md border-t-2 border-l-2 border-muted-foreground/40" /></span>
              {message.reply ? <button type="button" className="flex min-w-0 items-center gap-1.5 text-left hover:text-foreground" onClick={() => document.getElementById(`chat-msg-${message.reply_to_id}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}>
                <span className="flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">{replyAuthor?.avatarUrl ? <img src={replyAuthor.avatarUrl} alt="" className="size-full! object-cover" /> : <UserRound className="size-3" aria-hidden />}</span>
                <span className="shrink-0 font-semibold text-primary">@{replyAuthor?.display_name ?? "Member"}</span>
                <span className="truncate">{chatPlainText(decodeMentions(message.reply.body, nameOf)) || "Picture"}</span>
              </button> : <span className="truncate italic">Original message is no longer available</span>}
            </div> : null}
            {grouped ? <span><span className="sr-only">{chatTime(time)}</span></span> : <SmallAvatar profile={author} />}
            <div className="min-w-0">
              {grouped ? null : <p className="flex flex-wrap items-baseline gap-x-2 leading-[1.375rem]">
                <span className="text-[1em] font-semibold break-words">{author?.display_name ?? "Member"}<MemberBadges userId={message.author_id} /></span>
                <span className="text-xs text-muted-foreground">{chatTime(time)}</span>
              </p>}
              {message.body ? <ChatBody body={message.body} nameOf={nameOf} emojis={emojis} /> : null}
              {message.attachments.length ? <ChatAttachments paths={message.attachments} /> : null}
              {message.edited_at ? <span className="text-[0.6875em] text-muted-foreground" title={`Edited ${chatTime(new Date(message.edited_at))}`}>(edited)</span> : null}
            </div>
            <span className="flex self-start">
              {mine && message.body ? <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground/60 hover:text-foreground" disabled={busy} onClick={() => startEdit(message)} aria-label="Edit message"><Pencil className="h-3.5 w-3.5" aria-hidden /></Button> : null}
              {removable ? <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground/60 hover:text-foreground" disabled={busy} onClick={() => { if (editing?.id === message.id) cancelEdit(); void remove(message.id); }} aria-label="Remove message"><Trash2 className="h-3.5 w-3.5" aria-hidden /></Button> : null}
            </span>
          </li>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => { cancelEdit(); setReplyTo({ id: message.id, author_id: message.author_id, body: message.body }); setTimeout(() => input.current?.focus(), 0); }}><Reply aria-hidden /> Reply</ContextMenuItem>
              {mine && message.body ? <ContextMenuItem onSelect={() => startEdit(message)}><Pencil aria-hidden /> Edit</ContextMenuItem> : null}
            </ContextMenuContent>
          </ContextMenu>;
        })}
      </ul>
      </div>
    </div>
    </div>
    <div className="chat-composer px-3 pt-1 pb-3 md:px-4" onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
      onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); addPictures(Array.from(event.dataTransfer.files)); }}>
      {error ? <p role="alert" className="mb-2 text-xs text-destructive">{error}</p> : null}
      {editing ? <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-chat-input px-3 py-1 text-sm">
        <p className="truncate text-muted-foreground">Editing your message</p>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Cancel edit" onClick={cancelEdit}><X className="size-4" aria-hidden /></Button>
      </div> : null}
      {replyTo ? <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-chat-input px-3 py-1 text-sm">
        <p className="truncate text-muted-foreground">Replying to <span className="font-semibold text-foreground">{byId.get(replyTo.author_id)?.display_name ?? "Member"}</span>: {chatPlainText(decodeMentions(replyTo.body, nameOf), 80) || "Picture"}</p>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><X className="size-4" aria-hidden /></Button>
      </div> : null}
      {mentionList.length ? <ul role="listbox" aria-label="Members to mention" className="mb-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg">
        {mentionList.map((member) => <li key={member.user_id} role="option" aria-selected={member === mentionPick}>
          <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pickMention(member.display_name)}
            className={`grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-1.5 text-left ${member === mentionPick ? "bg-accent text-foreground" : "hover:bg-accent/50"}`}>
            <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
              {member.avatarUrl ? <img src={member.avatarUrl} alt="" className="size-full rounded-full object-cover" /> : <UserRound className="size-4 text-muted-foreground" aria-hidden />}
              {member.online ? <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-popover bg-emerald-500" aria-hidden /> : null}
            </span>
            <span className="truncate font-semibold">{member.display_name}</span>
            <span className="text-xs text-muted-foreground">{member.online ? "Active now" : ""}</span>
          </button>
        </li>)}
      </ul> : null}
      <div className="mb-1 flex items-center gap-1">
        <ChatEmojiPicker emojis={emojiList} onPick={insertAtCursor} />
        <Button type="button" variant="ghost" size="icon" className="size-10 rounded-full text-muted-foreground hover:text-foreground" aria-label="Add pictures or GIFs" disabled={busy || !!editing || pictures.length >= MAX_CHAT_IMAGES} onClick={() => filePicker.current?.click()}><ImagePlus aria-hidden /></Button>
        <input ref={filePicker} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(event) => { addPictures(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </div>
      <div className="rounded-[1.75rem] bg-chat-input py-1.5 pr-1.5 pl-3">
      {pictures.length && !editing ? <ul aria-label="Pictures to send" className="flex gap-2 overflow-x-auto px-1 pt-1.5 pb-2">
        {pictures.map((picture, i) => <li key={picture.id} className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
          <img src={picture.preview} alt={`Picture ${i + 1} to send`} className="size-full object-cover" />
          {busy ? <span className="absolute inset-0 flex items-center justify-center bg-black/55"><Loader2 className="size-6 animate-spin text-white" aria-label="Uploading" /></span>
            : <button type="button" onClick={() => dropPicture(picture.id)} aria-label={`Remove picture ${i + 1}`} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black focus-visible:outline-2 focus-visible:outline-primary"><X className="size-3.5" aria-hidden /></button>}
        </li>)}
      </ul> : null}
      <div className="flex items-end gap-2">
        <textarea ref={input} onPaste={(event) => { const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/")); if (files.length) { event.preventDefault(); addPictures(files); } }} value={body} onChange={(event) => { setBody(event.target.value); setCaret(event.target.selectionStart); }} onSelect={(event) => setCaret(event.currentTarget.selectionStart)} rows={Math.min(6, body.split("\n").length)} maxLength={MAX_CHAT_BODY}
          onKeyDown={(e) => {
            if (mentionList.length && mentionPick && !e.nativeEvent.isComposing) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setMentionIndex((i) => (Math.min(i, mentionList.length - 1) + (e.key === "ArrowDown" ? 1 : mentionList.length - 1)) % mentionList.length); return; }
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(mentionPick.display_name); return; }
              if (e.key === "Escape") { e.preventDefault(); setMentionClosedAt(mention?.start ?? null); return; }
            }
            if (e.key === "Escape" && editing) { e.preventDefault(); cancelEdit(); return; } if (enterShouldSend(prefs, { key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing })) { e.preventDefault(); void send(); } }}
          aria-label={`Message to ${room.name}`} placeholder={`Message #${room.name}`}
          className="max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base leading-6 outline-hidden placeholder:text-muted-foreground" />
        <Button size="icon" className="chat-send size-11 shrink-0" onClick={send} disabled={busy || (!body.trim() && (!!editing || !pictures.length))} aria-label={editing ? "Save edit" : "Send"}>{editing ? <Check aria-hidden /> : <Send aria-hidden />}</Button>
      </div>
      </div>
      {body.length > MAX_CHAT_BODY - 200 ? <p className="mt-1 font-mono text-xs text-muted-foreground">{body.length}/{MAX_CHAT_BODY}</p> : null}
    </div>
  </section>;
}
