import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ChevronDown, ShieldAlert, TriangleAlert } from "lucide-react";
import { SecurityAlerts } from "@/components/security-alerts";
import { AccountFrame } from "@/components/account-frame";
import { myAccountOptions } from "@/lib/account-queries";
import { LOGIN_HISTORY_RETENTION_DAYS, NEW_ADDRESS_WINDOW_DAYS, membersToReview, newAddressSignIns, securityReviewOptions } from "@/lib/login-history";
import { LANDING_VISITS_SHOWN, LANDING_VISIT_RETENTION_DAYS, landingDetailsLine, landingVisitsOptions } from "@/lib/landing-visits";

export const Route = createFileRoute("/_authenticated/admin/security")({
  head: () => ({ meta: [{ title: "Sign-in Security — TRS Administration" }, { name: "description", content: "Private review of member sign-in addresses." }, { property: "og:title", content: "TRS Sign-in Security" }, { property: "og:description", content: "Private account security review." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  loader: async ({ context }) => { const account = await context.queryClient.ensureQueryData(myAccountOptions); if (!account.canReviewSecurity) throw redirect({ to: "/vault" }); await Promise.all([context.queryClient.ensureQueryData(securityReviewOptions), context.queryClient.ensureQueryData(landingVisitsOptions)]); },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Sign-in security could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: SecurityPage,
});

function hours(ms: number) { return `${(ms / 3600000).toFixed(1)} h`; }

function SecurityPage() {
  const { data } = useSuspenseQuery(securityReviewOptions);
  const [onlyFlagged, setOnlyFlagged] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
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

  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Administration · Account security</p>
    <h1 className="mt-3 flex items-center gap-3 font-display text-3xl font-semibold"><ShieldAlert className="size-8 shrink-0" />Sign-in security</h1>
    <p className="mt-4 text-sm leading-6 text-muted-foreground">Every sign-in address is kept for {LOGIN_HISTORY_RETENTION_DAYS} days. A member is flagged when they signed in from an address they had never used before within the last {NEW_ADDRESS_WINDOW_DAYS} days. Compare it with their time on the site before acting — phone networks and VPNs change addresses often. Flags never block anyone.</p>

    <SecurityAlerts names={names} />
    <LandingVisitors />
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

/** Addresses and device details of everyone who opened the public landing page; not tied to any account. */
function LandingVisitors() {
  const { data } = useSuspenseQuery(landingVisitsOptions);
  const [open, setOpen] = useState(false);
  const addresses = useMemo(() => new Set(data.rows.map((r) => r.ip)).size, [data.rows]);
  return <section className="mt-8 border border-border" data-testid="landing-visitors">
    <button type="button" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
      <span className="min-w-0"><span className="block font-semibold">Landing page visitors</span>
        <span className="mt-1 block text-xs text-muted-foreground">{data.total} visits · {addresses} addresses{data.total > data.rows.length ? ` in the newest ${LANDING_VISITS_SHOWN}` : ""}</span></span>
      <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div className="border-t border-border p-4">
      <p className="text-sm leading-6 text-muted-foreground">Everyone who opens the public landing page, signed in or not. An address is saved at most once every ten minutes and deleted after {LANDING_VISIT_RETENTION_DAYS} days. These are not linked to any account.</p>
      <ul className="mt-4 space-y-3 text-sm">{data.rows.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-l-2 border-border pl-3">
        <span className="min-w-0 break-words"><span className="font-mono">{r.ip}</span><span className="ml-2 text-xs text-muted-foreground">{r.device}</span>
          <span className="block text-xs text-muted-foreground">{landingDetailsLine(r.details)}</span>
          <span className="block break-all font-mono text-[11px] text-muted-foreground/80">{r.user_agent}</span></span>
        <time className="shrink-0 text-xs text-muted-foreground">{new Date(r.seen_at).toLocaleString()}</time>
      </li>)}</ul>
      {data.rows.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No visits recorded yet.</p>}
    </div>}
  </section>;
}
