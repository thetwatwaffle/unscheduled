import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ShieldAlert, TriangleAlert } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { LOGIN_HISTORY_RETENTION_DAYS, NEW_ADDRESS_WINDOW_DAYS, membersToReview, newAddressSignIns, securityReviewOptions } from "@/lib/login-history";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin/security")({
  head: () => ({ meta: [{ title: "Sign-in Security — TRS Administration" }, { name: "description", content: "Private review of member sign-in addresses." }, { property: "og:title", content: "TRS Sign-in Security" }, { property: "og:description", content: "Private account security review." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  loader: async ({ context }) => { const account = await context.queryClient.ensureQueryData(myAccountOptions); if (!account.canReviewSecurity) throw redirect({ to: "/vault" }); await context.queryClient.ensureQueryData(securityReviewOptions); },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Sign-in security could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: SecurityPage,
});

function hours(ms: number) { return `${(ms / 3600000).toFixed(1)} h`; }

function SecurityPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data } = useSuspenseQuery(securityReviewOptions);
  const client = useQueryClient();
  const [onlyFlagged, setOnlyFlagged] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [officer, setOfficer] = useState(data.officerId ?? "");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const names = useMemo(() => new Map(data.profiles.map((p) => [p.id, p.display_name || p.username])), [data.profiles]);
  const time = useMemo(() => new Map(data.times.map((t) => [t.user_id, Number(t.total_ms)])), [data.times]);
  const flaggedRows = useMemo(() => newAddressSignIns(data.rows), [data.rows]);
  const review = useMemo(() => membersToReview(data.rows, Date.now()), [data.rows]);
  const members = useMemo(() => {
    const byUser = new Map<string, typeof data.rows>();
    for (const r of data.rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
    return [...byUser.entries()].map(([id, rows]) => ({ id, rows, addresses: new Set(rows.map((r) => r.ip)).size, flagged: review.has(id) }))
      .sort((a, b) => Number(b.flagged) - Number(a.flagged) || Date.parse(b.rows[0]?.signed_in_at ?? "") - Date.parse(a.rows[0]?.signed_in_at ?? ""));
  }, [data.rows, review]);
  const shown = onlyFlagged ? members.filter((m) => m.flagged) : members;

  async function saveOfficer() {
    setBusy(true); setStatus("");
    const { error } = await supabase.rpc("set_security_officer", { _user_id: officer || (null as unknown as string) });
    setStatus(error ? "The security officer could not be saved." : "Security officer saved.");
    await client.invalidateQueries({ queryKey: ["login-security-review"] });
    setBusy(false);
  }

  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Administration · Account security</p>
    <h1 className="mt-3 flex items-center gap-3 font-display text-3xl font-semibold"><ShieldAlert className="size-8 shrink-0" />Sign-in security</h1>
    <p className="mt-4 text-sm leading-6 text-muted-foreground">Every sign-in address is kept for {LOGIN_HISTORY_RETENTION_DAYS} days. A member is flagged when they signed in from an address they had never used before within the last {NEW_ADDRESS_WINDOW_DAYS} days. Compare it with their time on the site before acting — phone networks and VPNs change addresses often. Flags never block anyone.</p>

    {account.isOwner && <section className="mt-8 border-t border-border pt-6">
      <h2 className="font-display text-xl">Chief Website Security Officer</h2>
      <p className="mt-2 text-sm text-muted-foreground">Only you and this admin can see everyone's sign-in addresses.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label htmlFor="officer" className="sr-only">Security officer</label>
        <select id="officer" value={officer} onChange={(e) => setOfficer(e.target.value)} className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">No officer assigned</option>
          {data.adminIds.map((id) => <option key={id} value={id}>{names.get(id) ?? "Admin"}</option>)}
        </select>
        <Button disabled={busy} onClick={() => void saveOfficer()}>{busy ? "Saving…" : "Save officer"}</Button>
      </div>
      {status && <p role="status" className="mt-3 text-sm text-primary">{status}</p>}
    </section>}

    <label className="mt-8 flex items-center gap-3 text-sm"><input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />Flagged members only · {review.size}</label>
    <ul className="mt-6 divide-y divide-border">{shown.map((m) => <li key={m.id} className="py-5">
      <button type="button" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-left" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>
        <span className="min-w-0"><span className="flex items-center gap-2 font-semibold">{m.flagged && <TriangleAlert aria-label="Flagged" className="size-4 shrink-0 text-destructive" />}<span className="truncate">{names.get(m.id) ?? "Deleted member"}</span></span>
          <span className="mt-1 block text-xs text-muted-foreground">{m.rows.length} sign-ins · {m.addresses} addresses · {hours(time.get(m.id) ?? 0)} on site total</span></span>
        <span className="shrink-0 font-mono text-xs uppercase text-primary">{open === m.id ? "Hide" : "Show"}</span>
      </button>
      {open === m.id && <ul className="mt-4 space-y-2 text-sm">{m.rows.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-l-2 border-border pl-3">
        <span className="min-w-0 break-words"><span className="font-mono">{r.ip}</span>{flaggedRows.has(r.id) && <span className="ml-2 text-xs text-destructive">New address</span>}<span className="block text-xs text-muted-foreground">{r.device}</span></span>
        <time className="shrink-0 text-xs text-muted-foreground">{new Date(r.signed_in_at).toLocaleString()}</time>
      </li>)}</ul>}
    </li>)}</ul>
    {shown.length === 0 && <p className="mt-6 text-sm text-muted-foreground">{onlyFlagged ? "No members flagged right now." : "No sign-ins recorded yet."}</p>}
  </main></AccountFrame>;
}
