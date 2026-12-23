import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, MoreVertical, Trash2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { useAccountSession } from "@/components/account-session";
import { ChatEmojiImage } from "@/components/chat-emoji";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { chatEmojisOptions, type ChatEmoji } from "@/lib/chat-emoji-queries";
import { EMOJI_NAME, emojiNameFromFile, MAX_CHAT_EMOJIS, prepareEmojiFile, tidyEmojiName } from "@/lib/chat-uploads";
import { memberProfilesOptions } from "@/lib/member-profile-queries";

export const Route = createFileRoute("/_authenticated/chat-emojis")({
  head: () => ({ meta: [
    { title: "Custom Emoji — The Reference Standard" }, { name: "description", content: "The shared list of custom emoji for TRS chat." },
    { property: "og:title", content: "TRS Custom Emoji" }, { property: "og:description", content: "The shared list of custom emoji for TRS chat." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(chatEmojisOptions),
    context.queryClient.ensureQueryData(memberProfilesOptions),
    context.queryClient.ensureQueryData(myAccountOptions),
  ]),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-2xl px-5 py-16">The emoji list could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-2xl px-5 py-16">That page was not found.</p></AccountFrame>,
  component: ChatEmojisPage,
});

type Chosen = { id: string; file: File; preview: string; name: string; problem: string };

function ChatEmojisPage() {
  const { data: emojis } = useSuspenseQuery(chatEmojisOptions);
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const { data: me } = useSuspenseQuery(myAccountOptions);
  const myId = useAccountSession()?.id ?? "";
  const client = useQueryClient();
  const canUpload = me.level === "admin" || me.level === "moderator" || me.level === "staff";
  const canRemove = (emoji: ChatEmoji) => canUpload && (emoji.created_by === myId || me.level === "admin" || me.level === "moderator");
  const slots = Math.max(0, MAX_CHAT_EMOJIS - emojis.length);
  const picker = useRef<HTMLInputElement | null>(null);
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  useEffect(() => () => { for (const item of chosenRef.current) URL.revokeObjectURL(item.preview); }, []);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ChatEmoji | null>(null);

  function choose(files: File[]) {
    const room = slots - chosen.length;
    if (files.length > room) toast.error(room > 0 ? `Only ${room} emoji slot${room === 1 ? " is" : "s are"} left. The first ${room} were kept.` : "The emoji list is full.");
    const taken = new Set([...emojis.map((e) => e.name.toLowerCase()), ...chosen.map((c) => c.name.toLowerCase())]);
    const added = files.slice(0, Math.max(0, room)).map((file): Chosen => {
      let name = emojiNameFromFile(file.name);
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${emojiNameFromFile(file.name).slice(0, 29)}_${n}`;
      taken.add(name.toLowerCase());
      return { id: crypto.randomUUID(), file, preview: URL.createObjectURL(file), name, problem: "" };
    });
    if (added.length) setChosen((current) => [...current, ...added]);
  }
  function discard(id: string) {
    setChosen((current) => current.filter((item) => { if (item.id === id) URL.revokeObjectURL(item.preview); return item.id !== id; }));
  }

  async function upload() {
    if (busy) return;
    setBusy(true);
    let saved = 0;
    try {
      // One at a time, so each name and the 250 limit are checked in order.
      for (const item of chosen) {
        let problem = "";
        let path = "";
        try {
          const name = tidyEmojiName(item.name);
          if (!EMOJI_NAME.test(name)) throw new Error("Names need 2 to 32 letters, numbers or underscores.");
          const ready = await prepareEmojiFile(item.file);
          path = `${myId}/${crypto.randomUUID()}.${ready.extension}`;
          const { error: failed } = await supabase.storage.from("chat-emojis").upload(path, ready.blob, { cacheControl: "31536000", contentType: ready.type });
          if (failed) { path = ""; throw new Error("The picture could not be uploaded."); }
          const { error } = await supabase.from("chat_emojis").insert({ name, path, created_by: myId });
          if (error) throw new Error(error.code === "P0001" ? error.message : error.code === "23505" ? "An emoji with that name already exists" : "The emoji could not be saved.");
          saved++;
          URL.revokeObjectURL(item.preview);
          setChosen((current) => current.filter((other) => other.id !== item.id));
        } catch (caught) {
          if (path) void supabase.storage.from("chat-emojis").remove([path]);
          problem = caught instanceof Error ? caught.message : "The emoji could not be saved.";
          setChosen((current) => current.map((other) => (other.id === item.id ? { ...other, problem } : other)));
        }
      }
    } finally {
      setBusy(false);
      if (saved) { toast.success(saved === 1 ? "Emoji added." : `${saved} emoji added.`); await client.invalidateQueries({ queryKey: ["chat-emojis"] }); }
    }
  }

  async function remove(emoji: ChatEmoji) {
    setRemoving(null);
    // The list entry goes first; storage lets the picture go only once it is no longer listed.
    const { data, error } = await supabase.from("chat_emojis").delete().eq("id", emoji.id).select("id");
    if (error || !data.length) { toast.error("That emoji could not be removed."); return; }
    void supabase.storage.from("chat-emojis").remove([emoji.path]);
    toast.success(`:${emoji.name}: removed.`);
    await client.invalidateQueries({ queryKey: ["chat-emojis"] });
  }

  const byId = new Map(profiles.map((p) => [p.user_id, p]));
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center border-b border-border py-3">
        <Button asChild variant="ghost" size="icon" className="size-11"><Link to="/chat" aria-label="Back to chat"><ArrowLeft aria-hidden /></Link></Button>
        <h1 className="truncate text-center font-display text-xl font-bold">Emoji</h1>
      </header>

      {canUpload ? <>
        <Button className="mt-5 h-12 w-full rounded-xl text-base font-semibold" disabled={slots === 0} onClick={() => picker.current?.click()}>Upload Emoji</Button>
        <input ref={picker} type="file" accept="image/png,image/webp,image/gif,image/jpeg" multiple hidden onChange={(event) => { choose(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </> : null}
      <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">
        {canUpload ? `Add up to ${MAX_CHAT_EMOJIS} custom emoji that anyone can use in TRS chat. Still and animated emoji share the same ${MAX_CHAT_EMOJIS} slots.`
          : "Custom emoji that anyone can use in TRS chat. Staff add them here; pick one with the emoji button above the message box, or type its name between colons."}
      </p>

      {canUpload ? <>
        <h2 className="mt-6 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Upload requirements</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-6 text-[15px] text-muted-foreground">
          <li>File type: PNG, WEBP, GIF, JPEG</li>
          <li>Dimensions: 64x64, 128x128 or 256x256. Other still pictures are resized to 128x128 for you; animated GIFs must already be one of these sizes</li>
          <li>File size: up to 1 MB</li>
          <li>Naming: emoji names must be at least 2 characters long and can only contain letters, numbers and underscores</li>
        </ul>
      </> : null}

      <h2 className="mt-8 text-sm font-bold tracking-wide uppercase">Emoji - {slots} slot{slots === 1 ? "" : "s"} available</h2>
      {emojis.length ? <ul className="mt-4 overflow-hidden rounded-2xl bg-card">
        {emojis.map((emoji, i) => {
          const owner = byId.get(emoji.created_by);
          return <li key={emoji.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-4 pl-4">
            <span className="flex size-10 items-center justify-center overflow-hidden text-[0.5rem]"><ChatEmojiImage emoji={emoji} className="size-10 object-contain" /></span>
            <div className={`grid min-h-16 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 pr-2 ${i ? "border-t border-border" : ""}`}>
              <p className="truncate text-lg font-medium"><span className="text-muted-foreground">:</span>{emoji.name}<span className="text-muted-foreground">:</span></p>
              <span className="max-w-28 truncate text-sm text-muted-foreground sm:max-w-48">{owner?.display_name ?? "Former member"}</span>
              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">{owner?.avatarUrl ? <img src={owner.avatarUrl} alt="" className="size-full object-cover" /> : <UserRound className="size-4 text-muted-foreground" aria-hidden />}</span>
              {canRemove(emoji) ? <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-10" aria-label={`Options for ${emoji.name}`}><MoreVertical aria-hidden /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end"><DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(emoji)}><Trash2 aria-hidden />Remove emoji</DropdownMenuItem></DropdownMenuContent>
              </DropdownMenu> : <span className="size-10" aria-hidden />}
            </div>
          </li>;
        })}
      </ul> : <p className="mt-4 rounded-2xl bg-card p-6 text-sm text-muted-foreground">No custom emoji yet.</p>}
    </main>

    <Dialog open={chosen.length > 0} onOpenChange={(open) => { if (!open && !busy) { for (const item of chosen) URL.revokeObjectURL(item.preview); setChosen([]); } }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Name your emoji</DialogTitle><DialogDescription>Members type the name between colons, like :waffle:.</DialogDescription></DialogHeader>
        <ul className="flex flex-col gap-3">
          {chosen.map((item) => <li key={item.id}>
            <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3">
              <img src={item.preview} alt="" className="size-10 object-contain" />
              <Input value={item.name} maxLength={32} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                onBlur={() => setChosen((current) => current.map((other) => (other.id === item.id ? { ...other, name: tidyEmojiName(other.name) } : other)))} aria-label={`Name for ${item.file.name}`} disabled={busy}
                onChange={(event) => setChosen((current) => current.map((other) => (other.id === item.id ? { ...other, name: event.target.value, problem: "" } : other)))} />
              <Button variant="ghost" size="icon" className="size-9" aria-label={`Leave out ${item.file.name}`} disabled={busy} onClick={() => discard(item.id)}><X aria-hidden /></Button>
            </div>
            {item.problem ? <p role="alert" className="mt-1 pl-[3.25rem] text-xs text-destructive">{item.problem}</p> : null}
          </li>)}
        </ul>
        <DialogFooter><Button disabled={busy} onClick={() => void upload()}>{busy ? "Uploading…" : `Upload ${chosen.length} emoji`}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove :{removing?.name}:?</AlertDialogTitle>
          <AlertDialogDescription>Messages that used it will show its name as plain text. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={() => { if (removing) void remove(removing); }}>Remove emoji</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </AccountFrame>;
}
