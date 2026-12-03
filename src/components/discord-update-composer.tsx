import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, FileClock, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { postDiscordUpdate } from "@/lib/discord.functions";
import {
  buildUpdateAnnouncement,
  CURRENT_WEBSITE_VERSION,
  discordUpdateSchema,
  getPreparedUpdateNotes,
  nextUpdateVersion,
  type DiscordUpdateSummary,
} from "@/lib/update-notes";

export function DiscordUpdateComposer({ channelName, updates }: { channelName: string; updates: DiscordUpdateSummary[] }) {
  const latest = updates[0];
  const initialVersion = latest ? nextUpdateVersion(latest.version) : CURRENT_WEBSITE_VERSION;
  const queryClient = useQueryClient();
  const post = useServerFn(postDiscordUpdate);
  const [version, setVersion] = useState(initialVersion);
  const [notes, setNotes] = useState(() => getPreparedUpdateNotes(initialVersion));
  const [requestId, setRequestId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messageUrl, setMessageUrl] = useState("");
  const [sentVersion, setSentVersion] = useState("");
  const prepared = getPreparedUpdateNotes(version);
  const announcement = buildUpdateAnnouncement(version, notes);

  function review(event: React.FormEvent) {
    event.preventDefault();
    const id = crypto.randomUUID();
    const parsed = discordUpdateSchema.safeParse({ version, notes, requestId: id });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the version and update notes.");
      return;
    }
    setRequestId(id);
    setPreview(true);
    setError("");
    setMessageUrl("");
    setSentVersion("");
  }

  async function send() {
    const parsed = discordUpdateSchema.safeParse({ version, notes, requestId });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the version and update notes.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const result = await post({ data: parsed.data });
      const following = nextUpdateVersion(parsed.data.version);
      setMessageUrl(result.messageUrl);
      setSentVersion(parsed.data.version);
      setVersion(following);
      setNotes(getPreparedUpdateNotes(following));
      setPreview(false);
      setRequestId(null);
      await queryClient.invalidateQueries({ queryKey: ["discord-admin"] });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Discord could not confirm delivery. Check Announcements before sending again.");
    } finally {
      setSending(false);
    }
  }

  return <section className="mt-10 border-t border-border pt-7">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 font-display text-2xl"><FileClock className="h-5 w-5 text-primary" aria-hidden />Post update notes</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Publish the website first, then review and send these notes once. The next version fills in from your last posted update.</p>
      </div>
      <p className="text-xs text-muted-foreground">{latest ? `Last posted: v${latest.version}` : "No update notes posted yet"}</p>
    </div>

    <form className="mt-5 space-y-4" onSubmit={review}>
      <div>
        <label htmlFor="discord-update-version" className="block text-sm">Website version</label>
        <input id="discord-update-version" value={version} disabled={preview || sending} onChange={(event) => setVersion(event.target.value)} maxLength={32} required className="mt-2 h-12 w-full max-w-xs rounded-md border border-input bg-background px-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60" />
      </div>
      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor="discord-update-notes" className="block text-sm">Changes to include</label>
          {prepared && notes !== prepared && <Button type="button" variant="link" className="h-auto px-0" disabled={preview || sending} onClick={() => setNotes(prepared)}>Restore prepared notes</Button>}
        </div>
        <textarea id="discord-update-notes" value={notes} disabled={preview || sending} onChange={(event) => setNotes(event.target.value)} maxLength={1800} required rows={13} className="mt-2 w-full resize-y rounded-md border border-input bg-background px-4 py-3 text-base leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60" />
        {prepared && <p className="mt-2 text-xs text-muted-foreground">Prepared notes for v{version}; you can edit them before sending.</p>}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{announcement.length} / 2,000 including title</p>
        <Button type="submit" variant="outline" disabled={!notes.trim() || preview || sending}>Review update post</Button>
      </div>
    </form>

    {preview && <div className="mt-6 border-l-2 border-primary pl-4">
      <h3 className="font-medium">Confirm update post</h3>
      <p className="mt-2 text-sm text-muted-foreground">Destination: #{channelName}</p>
      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{announcement}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={() => void send()} disabled={sending}><Send className="h-4 w-4" />{sending ? "Sending…" : "Send update to Discord"}</Button>
        <Button variant="outline" disabled={sending} onClick={() => { setPreview(false); setRequestId(null); setError(""); }}>Back to notes</Button>
      </div>
    </div>}
    {error && <p role="alert" className="mt-4 whitespace-pre-wrap break-words text-sm text-destructive">{error}</p>}
    {messageUrl && <p role="status" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-primary">Update v{sentVersion} sent.<Button asChild variant="link" className="px-0"><a href={messageUrl} target="_blank" rel="noopener noreferrer">View on Discord<ExternalLink className="h-4 w-4" /></a></Button></p>}

    {updates.length > 0 && <div className="mt-7 border-t border-border pt-5">
      <h3 className="text-sm font-medium">Posted updates</h3>
      <ul className="mt-3 space-y-2">
        {updates.slice(0, 6).map((update) => <li key={update.version} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <a href={update.message_url} target="_blank" rel="noopener noreferrer" className="font-mono text-primary underline underline-offset-4">v{update.version}</a>
          <time dateTime={update.posted_at} className="text-xs text-muted-foreground">{new Date(update.posted_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</time>
        </li>)}
      </ul>
    </div>}
  </section>;
}
