import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2, ExternalLink, Megaphone, Search, Send } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { DiscordUpdateComposer } from "@/components/discord-update-composer";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { discordAdminOptions } from "@/lib/discord-queries";
import { checkLinkedDiscordMember, postDiscordAnnouncement } from "@/lib/discord.functions";
import { discordAnnouncementSchema } from "@/lib/discord-schema";

export const Route = createFileRoute("/_authenticated/admin/discord")({
  head: () => ({ meta: [
    { title: "Discord Administration — The Reference Standard" },
    { name: "description", content: "Private TRS Discord announcement and membership administration." },
    { property: "og:title", content: "TRS Discord Administration" },
    { property: "og:description", content: "Private announcement and linked-member controls for The Reference Standard." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(discordAdminOptions);
  },
  errorComponent: ({ error, reset }) => <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12"><h1 className="font-display text-3xl">Discord unavailable</h1><p role="alert" className="mt-4 break-words text-sm text-destructive">{error instanceof Error ? error.message : "Discord could not be loaded."}</p><Button onClick={reset} variant="outline" className="mt-5">Try again</Button></main></AccountFrame>,
  component: DiscordAdminPage,
});

function DiscordAdminPage() {
  const { data: status } = useSuspenseQuery(discordAdminOptions);
  const post = useServerFn(postDiscordAnnouncement);
  const check = useServerFn(checkLinkedDiscordMember);
  const [content, setContent] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [messageUrl, setMessageUrl] = useState("");
  const [memberId, setMemberId] = useState("");
  const [checking, setChecking] = useState(false);
  const [memberResult, setMemberResult] = useState("");
  const [memberError, setMemberError] = useState("");

  async function send() {
    const parsed = discordAnnouncementSchema.safeParse({ kind: "announcement", content, requestId });
    if (!parsed.success) { setSendError(parsed.error.issues[0]?.message ?? "Check your announcement."); return; }
    setSending(true); setSendError("");
    try {
      const result = await post({ data: parsed.data });
      setMessageUrl(result.messageUrl); setContent(""); setRequestId(null); setPreview(false);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Discord could not confirm delivery. Check Announcements before sending again.");
    } finally { setSending(false); }
  }

  async function checkMember() {
    if (!memberId) return;
    setChecking(true); setMemberError(""); setMemberResult("");
    try {
      const result = await check({ data: { userId: memberId } });
      setMemberResult(result.isMember ? `${result.discordName ?? "This linked account"} is in The Reference Standard.` : "This linked Discord account is not in The Reference Standard.");
    } catch (error) { setMemberError(error instanceof Error ? error.message : "Membership could not be checked."); }
    finally { setChecking(false); }
  }

  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12 md:py-16">
    <p className="font-mono text-xs uppercase text-primary">Administration · Discord</p>
    <h1 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Discord</h1>
    <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden /><span className="min-w-0 break-words">{status.guildName} · #{status.channelName}</span></p>

    <DiscordUpdateComposer channelName={status.channelName} updates={status.updates} />

    <section className="mt-10 border-t border-border pt-7">
      <h2 className="flex items-center gap-2 font-display text-2xl"><Megaphone className="h-5 w-5 text-primary" aria-hidden />Custom announcement</h2>
      <form className="mt-5 space-y-4" onSubmit={(event) => { event.preventDefault(); if (!content.trim()) return; setRequestId(crypto.randomUUID()); setPreview(true); setSendError(""); setMessageUrl(""); }}>
        <label htmlFor="discord-announcement" className="block text-sm">Message to #{status.channelName}</label>
        <textarea id="discord-announcement" value={content} disabled={preview || sending} onChange={(event) => setContent(event.target.value)} maxLength={2000} required rows={7} className="w-full resize-y rounded-md border border-input bg-background px-4 py-3 text-base leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60" />
        <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{content.length} / 2,000</p><Button type="submit" variant="outline" disabled={!content.trim() || preview || sending}>Review announcement</Button></div>
      </form>
      {preview && <div className="mt-6 border-l-2 border-primary pl-4">
        <h3 className="font-medium">Confirm announcement</h3>
        <p className="mt-2 text-sm text-muted-foreground">Destination: #{status.channelName}</p>
        <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{content.trim()}</p>
        <div className="mt-5 flex flex-wrap gap-3"><Button onClick={() => void send()} disabled={sending}><Send className="h-4 w-4" />{sending ? "Sending…" : "Send to Discord"}</Button><Button variant="outline" disabled={sending} onClick={() => { setPreview(false); setRequestId(null); setSendError(""); }}>Back to draft</Button></div>
      </div>}
      {sendError && <p role="alert" className="mt-4 whitespace-pre-wrap break-words text-sm text-destructive">{sendError}</p>}
      {messageUrl && <p role="status" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-primary">Announcement sent.<Button asChild variant="link" className="px-0"><a href={messageUrl} target="_blank" rel="noopener noreferrer">View on Discord<ExternalLink className="h-4 w-4" /></a></Button></p>}
    </section>

    <section className="mt-10 border-t border-border pt-7">
      <h2 className="font-display text-2xl">Server membership</h2>
      <label htmlFor="discord-linked-member" className="mt-5 block text-sm">Linked website member</label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <select id="discord-linked-member" value={memberId} disabled={checking} onChange={(event) => { setMemberId(event.target.value); setMemberResult(""); setMemberError(""); }} className="h-12 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">Select a member</option>
          {status.members.map((member) => <option key={member.userId} value={member.userId}>{member.name} · {member.discordName ?? "Linked Discord account"}</option>)}
        </select>
        <Button onClick={() => void checkMember()} disabled={!memberId || checking} className="min-h-12"><Search className="h-4 w-4" />{checking ? "Checking…" : "Check membership"}</Button>
      </div>
      {status.members.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No staff-verified Discord links yet.</p>}
      {memberResult && <p role="status" className="mt-4 break-words text-sm text-primary">{memberResult}</p>}
      {memberError && <p role="alert" className="mt-4 whitespace-pre-wrap break-words text-sm text-destructive">{memberError}</p>}
    </section>
  </main></AccountFrame>;
}