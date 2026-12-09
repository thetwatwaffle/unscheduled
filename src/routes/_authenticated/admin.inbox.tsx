import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Inbox, LockKeyhole } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { adminInboxOptions } from "@/lib/store-policies";

export const Route = createFileRoute("/_authenticated/admin/inbox")({
  head: () => ({ meta: [
    { title: "Admin Inbox — The Reference Standard" }, { name: "description", content: "Private list of admin tasks waiting for action." },
    { property: "og:title", content: "TRS Admin Inbox" }, { property: "og:description", content: "Administrator task inbox." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(adminInboxOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">The inbox could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: InboxPage,
});

function InboxPage() {
  const { data } = useSuspenseQuery(adminInboxOptions);
  const total = data.panicLocks.length + data.exemptions.length + data.pendingShipments + data.openDisputes + data.unreadFeedback;
  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Administration · Tasks</p>
    <h1 className="mt-2 flex items-center gap-3 font-display text-4xl font-semibold"><Inbox className="h-8 w-8 text-primary" /> Inbox</h1>
    <p className="mt-2 text-muted-foreground">{total === 0 ? "Nothing is waiting. You're all caught up." : `${total} task${total === 1 ? "" : "s"} waiting.`}</p>
    <PanicLocks locks={data.panicLocks} />
    <ul className="mt-8 grid gap-3 sm:grid-cols-2">
      <li className="rounded-lg border border-border p-4"><p className="font-display text-3xl">{data.unreadFeedback}</p><Link to="/admin/feedback" className="text-sm text-primary">Weekly member feedback</Link><p className="mt-2 text-xs text-muted-foreground">Review member suggestions and mark them read.</p></li>
      <li className="rounded-lg border border-border p-4"><p className="font-display text-3xl">{data.pendingShipments}</p><Link to="/admin/shipping" className="text-sm text-primary">Shipping proofs to review</Link></li>
      <li className="rounded-lg border border-border p-4"><p className="font-display text-3xl">{data.openDisputes}</p><Link to="/admin/orders" className="text-sm text-primary">Open disputes to decide</Link></li>
    </ul>
    <section className="mt-10">
      <h2 className="font-display text-2xl">"Harm reduction doesn't apply" requests <span className="text-muted-foreground">/ {data.exemptions.length}</span></h2>
      {data.exemptions.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No requests waiting.</p> :
        <ul className="mt-4 space-y-4">{data.exemptions.map((e) => <ExemptionRow key={e.vendorId} {...e} />)}</ul>}
    </section>
  </main></AccountFrame>;
}

function ExemptionRow({ vendorId, vendorName, note, requestedAt }: { vendorId: string; vendorName: string; note: string; requestedAt: string | null }) {
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function decide(approve: boolean) {
    setErr("");
    if (!approve && reply.trim().length < 3) { setErr("Add a short note telling the vendor what to fill in."); return; }
    setBusy(true);
    const { error } = await supabase.rpc("review_harm_reduction_exemption", { _vendor_id: vendorId, _approve: approve, _note: reply });
    setBusy(false);
    if (error) { setErr("That decision could not be saved. It may already be handled."); return; }
    await queryClient.invalidateQueries({ queryKey: ["admin", "inbox"] });
    await queryClient.invalidateQueries({ queryKey: ["market", "store-policies", vendorId] });
  }
  return <li className="rounded-lg border border-border p-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><p className="truncate font-medium">{vendorName}</p>
      <Link to="/market/$vendorId" params={{ vendorId }} className="shrink-0 text-sm text-primary">Review listings</Link></div>
    {requestedAt && <p className="text-xs text-muted-foreground">Requested {new Date(requestedAt).toLocaleString()}</p>}
    <p className="mt-2 text-sm">{note || <span className="text-muted-foreground">No reason given.</span>}</p>
    <Textarea aria-label={`Note to ${vendorName}`} rows={2} maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Note to vendor (required if sending back)" className="mt-3" />
    {err && <p role="alert" className="mt-2 text-sm text-destructive">{err}</p>}
    <div className="mt-3 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => decide(true)}>Sign off</Button><Button variant="outline" disabled={busy} onClick={() => decide(false)}>Send back</Button></div>
  </li>;
}

function PanicLocks({ locks }: { locks: { id: string; name: string; ip: string; adminAccount: boolean; lockedAt: string }[] }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (locks.length === 0) return null;
  async function unlock(id: string) {
    setBusy(id); setError("");
    const { error: rpcError } = await supabase.rpc("clear_panic_lock", { _id: id });
    if (rpcError) setError(rpcError.message || "The account could not be unlocked.");
    await client.invalidateQueries({ queryKey: ["admin", "inbox"] });
    setBusy(null);
  }
  return <section className="mt-8 rounded-lg border border-destructive/60 p-5">
    <h2 className="flex items-center gap-3 font-display text-2xl text-destructive"><LockKeyhole className="shrink-0" />Emergency locks <span className="text-muted-foreground">/ {locks.length}</span></h2>
    <p className="mt-2 text-sm leading-6 text-muted-foreground">An emergency PIN, device protection, or member self-lock restricted this account across all devices. It stays locked until reviewed. Contact the member through a trusted channel before unlocking.</p>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <ul className="mt-4 divide-y divide-border">{locks.map((l) => <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
      <span className="min-w-0"><span className="block truncate font-semibold">{l.name}{l.adminAccount && <span className="ml-2 text-xs text-primary">Admin account</span>}</span><span className="block break-words text-xs text-muted-foreground">{new Date(l.lockedAt).toLocaleString()} · <span className="font-mono">{l.ip}</span></span></span>
      <Button variant="outline" className="shrink-0" disabled={busy !== null} onClick={() => void unlock(l.id)}>{busy === l.id ? "Unlocking…" : "Unlock"}</Button>
    </li>)}</ul>
  </section>;
}
