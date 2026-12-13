import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Eye } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { memberAccountsOptions, myAccountOptions } from "@/lib/account-queries";
import { canViewAsTarget, viewAsStatusOptions } from "@/lib/view-as";
import { getViewAsAudit, setViewAsEnabled, startViewAs } from "@/lib/view-as.functions";

export const Route = createFileRoute("/_authenticated/admin/view-as")({
  head: () => ({ meta: [
    { title: "View as member — TRS Administration" },
    { name: "description", content: "Temporary pre-launch tool for the Admin account." },
    { property: "og:title", content: "TRS View as member" }, { property: "og:description", content: "Temporary pre-launch tool for the Admin account." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    const status = await context.queryClient.fetchQuery({ ...viewAsStatusOptions, staleTime: 0 });
    if (!status.canUse && !status.isOwner) throw redirect({ to: "/vault" });
    if (status.canUse) await context.queryClient.ensureQueryData(memberAccountsOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-4xl px-5 py-16">View as member could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: ViewAsPage,
});

function ViewAsPage() {
  const { data: status } = useSuspenseQuery({ ...viewAsStatusOptions, staleTime: 0 });
  const client = useQueryClient();
  const toggle = useServerFn(setViewAsEnabled);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function flip(enabled: boolean) {
    setBusy(true); setError("");
    try { await toggle({ data: { enabled } }); await client.invalidateQueries({ queryKey: ["view-as-status"] }); await client.invalidateQueries({ queryKey: ["view-as-audit"] }); }
    catch { setError("The switch could not be changed."); }
    finally { setBusy(false); }
  }
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
      <p className="font-mono text-xs uppercase text-primary">Administration · Pre-launch</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">View as member.</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">Sign in as any member or moderator to see exactly what they see and act as them, including their store. Every session is recorded for the owners and a banner stays on screen. Sessions end after two hours. Unlock codes, device verification, PGP keys, agreement acceptance and feedback can't be changed while viewing as someone, and private PGP messages stay unreadable.</p>
      {status.isOwner && <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-border p-4">
        <p className="text-sm">The tool is <strong>{status.enabled ? "switched on" : "switched off"}</strong>.{status.enabled ? " Turning it off ends every view-as session at once." : ""}</p>
        <Button variant={status.enabled ? "outline" : "default"} disabled={busy} onClick={() => { void flip(!status.enabled); }}>{status.enabled ? "Switch off" : "Switch on"}</Button>
      </section>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {status.canUse ? <MemberPicker /> : <p className="mt-8 text-sm text-muted-foreground">{status.enabled ? "This tool is only available to its assigned Admin account." : "Switch the tool on to use it."}</p>}
      {status.isOwner && <Audit />}
    </main>
  </AccountFrame>;
}

function MemberPicker() {
  const { data: members } = useSuspenseQuery(memberAccountsOptions);
  const client = useQueryClient();
  const navigate = useNavigate();
  const start = useServerFn(startViewAs);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((member) => canViewAsTarget(member.level, member.isSelf) && (!term || member.username.toLowerCase().includes(term) || member.display_name.toLowerCase().includes(term)));
  }, [members, search]);
  async function view(id: string) {
    setBusyId(id); setError("");
    try {
      const result = await start({ data: { targetUserId: id } });
      if (!result.success) { setError(result.message); return; }
      await client.cancelQueries(); client.clear();
      const { error: sessionError } = await supabase.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
      if (sessionError) { setError("Could not switch accounts. Log in again."); return; }
      await navigate({ to: "/vault" });
    } catch { setError("Could not start. Try again."); }
    finally { setBusyId(null); }
  }
  return <section className="mt-8">
    <label className="block text-xs uppercase tracking-widest text-muted-foreground" htmlFor="view-as-search">Find a member</label>
    <Input id="view-as-search" className="mt-2 max-w-sm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Username" />
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <ul className="mt-5 divide-y divide-border border-y border-border">
      {shown.map((member) => <li key={member.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
        <div className="min-w-0"><p className="truncate text-sm font-medium">{member.display_name}</p><p className="truncate font-mono text-xs text-muted-foreground">{member.username} · {member.level}</p></div>
        <Button size="sm" variant="outline" disabled={busyId !== null} onClick={() => { void view(member.id); }}><Eye />{busyId === member.id ? "Opening…" : "View as"}</Button>
      </li>)}
      {shown.length === 0 && <li className="py-4 text-sm text-muted-foreground">No members match.</li>}
    </ul>
  </section>;
}

function Audit() {
  const load = useServerFn(getViewAsAudit);
  const { data } = useQuery({ queryKey: ["view-as-audit"], queryFn: () => load(), refetchInterval: 30_000 });
  return <section className="mt-10"><h2 className="font-mono text-xs uppercase tracking-widest text-primary">Recent sessions</h2>
    {!data?.length ? <p className="mt-3 text-sm text-muted-foreground">No sessions yet.</p> : <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
      {data.map((row) => <li key={row.sessionId} className="py-2"><span className="font-medium">{row.admin ?? "?"}</span> as <span className="font-medium">{row.target ?? "?"}</span><span className="block font-mono text-xs text-muted-foreground">{new Date(row.startedAt).toLocaleString()} → {row.endedAt ? `${new Date(row.endedAt).toLocaleString()} (${row.endedReason ?? "ended"})` : "open"}</span></li>)}
    </ul>}
  </section>;
}
