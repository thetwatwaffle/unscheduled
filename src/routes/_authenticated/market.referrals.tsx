import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ArrowLeft, UserPlus } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarketSelect } from "@/components/market/market-select";
import { myAccountOptions } from "@/lib/account-queries";
import { myStoreOptions } from "@/lib/market-queries";
import { MAX_REFERRAL_HANDLE, myReferralsOptions, referableStores, referralPlatformLabel, referralPlatforms, referralProblem, referralStatusLabels, referralStoresOptions, sendReferral, toReferralPlatform, verifiedByStore } from "@/lib/referrals";

export const Route = createFileRoute("/_authenticated/market/referrals")({
  head: () => ({ meta: [
    { title: "Referrals — TRS Markets" }, { name: "description", content: "Refer someone to a TRS Markets vendor." },
    { property: "og:title", content: "Referrals — TRS Markets" }, { property: "og:description", content: "Members-only vendor referrals." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { store?: string } => {
    const store = search["store"];
    return typeof store === "string" && store ? { store } : {};
  },
  loader: async ({ context }) => {
    const [account] = await Promise.all([
      context.queryClient.ensureQueryData(myAccountOptions),
      context.queryClient.ensureQueryData(myStoreOptions),
      context.queryClient.ensureQueryData(referralStoresOptions),
    ]);
    await context.queryClient.ensureQueryData(myReferralsOptions(account.id));
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-3xl px-5 py-16">Referrals could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-3xl px-5 py-16">This page doesn't exist.</p></AccountFrame>,
  component: ReferralsPage,
});

function ReferralsPage() {
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: myStore } = useSuspenseQuery(myStoreOptions);
  const { data: allStores } = useSuspenseQuery(referralStoresOptions);
  const { data: mine } = useSuspenseQuery(myReferralsOptions(account.id));
  const stores = referableStores(allStores, myStore?.id ?? null);
  const [vendorId, setVendorId] = useState(() => stores.find((s) => s.vendorId === search.store)?.vendorId ?? (stores.length === 1 ? (stores[0]?.vendorId ?? "") : ""));
  const [platform, setPlatform] = useState("");
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const chosen = stores.find((s) => s.vendorId === vendorId);
  const storeName = (id: string) => allStores.find((s) => s.vendorId === id)?.name ?? "A store";

  async function submit(e: FormEvent) {
    e.preventDefault(); setMsg(""); setErr("");
    const problem = referralProblem(vendorId, platform, handle);
    const app = toReferralPlatform(platform);
    if (problem || !app) { setErr(problem || "Choose the app this person is on."); return; }
    setBusy(true);
    try {
      await sendReferral(account.id, vendorId, app, handle);
      await queryClient.invalidateQueries({ queryKey: myReferralsOptions(account.id).queryKey });
      setHandle("");
      setMsg(`Referral sent to ${chosen?.name ?? "the store"}. It is added to your account once the vendor invites them, they join and the vendor verifies it.`);
    } catch (error) { setErr(error instanceof Error ? error.message : "Your referral could not be sent."); }
    finally { setBusy(false); }
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link to="/vault" className="inline-flex items-center gap-2 font-mono text-xs uppercase text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> The Vault</Link>
      <h1 className="mt-6 flex items-center gap-3 font-display text-4xl font-semibold"><UserPlus className="h-7 w-7 shrink-0 text-primary" aria-hidden />Referrals</h1>
      <p className="mt-3 text-muted-foreground">Know someone a vendor should meet? Tell the vendor where to find them. The vendor decides what referrals earn.</p>

      {stores.length === 0 ? <p className="mt-8 rounded-lg border border-border p-5 text-sm text-muted-foreground">No store is accepting referrals right now.</p> :
        <form onSubmit={submit} aria-label="Refer someone" className="mt-8 space-y-5 rounded-lg border border-border p-5">
          <div><p className="mb-2 text-sm">Store</p><MarketSelect required label="Choose a store" value={vendorId} onChange={setVendorId} options={stores.map((s) => ({ value: s.vendorId, label: s.name }))} /></div>
          {chosen ? <div className="rounded-md border border-primary/60 p-4"><p className="font-mono text-xs uppercase text-primary">What referrals earn at {chosen.name}</p>
            <p className="mt-2 whitespace-pre-line break-words text-sm">{chosen.rewards || "The vendor has not posted what referrals earn yet."}</p></div> : null}
          <div><p className="mb-2 text-sm">Where is this person?</p><MarketSelect required label="Choose an app" value={platform} onChange={setPlatform} options={referralPlatforms.map((p) => ({ value: p.id, label: p.label }))} /></div>
          <div><label htmlFor="referral-handle" className="text-sm">Their username</label>
            <Input id="referral-handle" aria-required type="text" value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={MAX_REFERRAL_HANDLE} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={platform === "email" ? "name@example.com" : "@username"} className="mt-2" />
            <p className="mt-1 text-xs text-muted-foreground">Only you and the vendor can see this. Please make sure the person is happy to be contacted.</p></div>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
          <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send referral"}</Button>
        </form>}

      <section className="mt-10">
        <h2 className="font-mono text-xs uppercase text-primary">Your referrals / {mine.length}</h2>
        {verifiedByStore(mine).length ? <ul aria-label="Verified referrals" className="mt-3 flex flex-wrap gap-2">{verifiedByStore(mine).map((t) => <li key={t.vendorId} className="rounded-full border border-primary px-3 py-1 text-sm">{storeName(t.vendorId)}: <span className="font-semibold tabular-nums">{t.verified}</span> verified</li>)}</ul> : null}
        {mine.length ? <ul className="mt-3 space-y-3">{mine.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-md border border-border p-3">
          <div className="min-w-0"><p className="break-all font-mono text-sm">{r.handle}</p>
            <p className="mt-1 text-xs text-muted-foreground">{referralPlatformLabel(r.platform)} · {storeName(r.vendorId)} · {new Date(r.createdAt).toLocaleDateString([], { dateStyle: "medium" })}</p></div>
          <span className={`shrink-0 font-mono text-[10px] uppercase ${r.status === "counted" ? "text-primary" : "text-muted-foreground"}`}>{referralStatusLabels[r.status]}</span>
        </li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">You haven't referred anyone yet.</p>}
      </section>
    </main>
  </AccountFrame>;
}
