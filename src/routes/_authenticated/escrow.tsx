import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Copy, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { testnetWalletOptions } from "@/lib/monero-testnet-queries";
import { testXmrBalanceOptions } from "@/lib/market-order-queries";
import { refreshTestnetDeposits } from "@/lib/monero-testnet.functions";
import { formatTestXmr, TESTNET_CONFIRMATIONS } from "@/lib/monero-testnet";
import { myAccountOptions } from "@/lib/account-queries";
import { guardMemberFeatureAccess } from "@/lib/member-route-access";
import { MainnetWalletPanel } from "@/components/mainnet-wallet-panel";
import { mainnetWalletOptions, mainnetXmrBalanceOptions } from "@/lib/monero-mainnet-queries";

export const Route = createFileRoute("/_authenticated/escrow")({
  beforeLoad: ({ context, location }) => guardMemberFeatureAccess(context.queryClient, location.pathname),
  head: () => ({ meta: [
    { title: "Monero Escrow — The Reference Standard" },
    { name: "description", content: "Private TRS real-XMR mainnet wallet, escrow balances, and separate testnet deposit tracking." },
    { property: "og:title", content: "TRS Monero Escrow" },
    { property: "og:description", content: "Member-only real-XMR wallet and escrow tracking for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    // While escrow is not offered to vendors and customers, only admins can still open this page.
    if (!XMR_ESCROW_OFFERED) { const account = await context.queryClient.ensureQueryData(myAccountOptions); if (!account?.isAdmin) throw redirect({ to: "/vault" }); }
    await Promise.all([context.queryClient.ensureQueryData(mainnetWalletOptions), context.queryClient.ensureQueryData(mainnetXmrBalanceOptions), context.queryClient.ensureQueryData(testnetWalletOptions), context.queryClient.ensureQueryData(testXmrBalanceOptions), context.queryClient.ensureQueryData(myAccountOptions)]); },
  component: EscrowPage,
  errorComponent: EscrowError,
});

function EscrowError() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Escrow couldn't load</h1>
      <p className="mt-2 text-sm text-muted-foreground">The connection dropped while loading your test wallet. Your balance and deposits are safe.</p>
      <button type="button" className="mt-6 rounded-md border px-4 py-2 text-sm" onClick={() => { void router.invalidate(); }}>Try again</button>
    </div>
  );
}

function EscrowPage() {
  const { data } = useSuspenseQuery(testnetWalletOptions);
  const { data: balance } = useSuspenseQuery(testXmrBalanceOptions);
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const queryClient = useQueryClient();
  const refresh = useServerFn(refreshTestnetDeposits);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const confirmed = data.deposits.filter(d => d.status === "confirmed").reduce((sum, d) => sum + BigInt(d.amount_atomic), 0n);
  const pending = data.deposits.filter(d => ["pending", "confirming", "locked"].includes(d.status)).reduce((sum, d) => sum + BigInt(d.amount_atomic), 0n);
  async function checkDeposits() {
    setBusy(true); setError("");
    try { await refresh(); await queryClient.invalidateQueries({ queryKey: testnetWalletOptions.queryKey }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The testnet wallet could not be checked."); }
    finally { setBusy(false); }
  }
  async function copyAddress() {
    if (!data.account) return;
    try { await navigator.clipboard.writeText(data.account.address); setCopied(true); }
    catch { setError("The address could not be copied. Select it to copy manually."); }
  }
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-5xl px-5 py-12 md:px-6 md:py-16">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div><p className="font-mono text-xs uppercase text-primary">TRS Markets / Monero</p><h1 className="mt-3 font-display text-3xl font-semibold md:text-4xl">Monero escrow</h1></div>
        <span className="flex items-center gap-2 border border-primary px-3 py-2 font-mono text-xs text-primary"><ShieldCheck className="h-4 w-4" />XMR ESCROW</span>
      </div>
      <div className="mt-5 flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/orders"><Wallet /> My orders</Link></Button>{account.isAdmin && <Button asChild variant="outline"><Link to="/admin/testnet"><ShieldCheck /> Node diagnostics</Link></Button>}</div>
      <MainnetWalletPanel />
      <div className="mt-14 border-t border-border pt-8"><p className="font-mono text-xs uppercase text-primary">Separate prototype</p><h2 className="mt-2 font-display text-2xl">Testnet wallet</h2><p className="mt-4 border-l-2 border-primary pl-4 text-sm text-muted-foreground">Test XMR only. Do not send real funds to the testnet address below. Testnet withdrawals, vendor payouts, and automatic releases remain disabled.</p></div>
      <section className="mt-8 grid gap-5 border-y border-border py-6 sm:grid-cols-3" aria-label="Test-XMR order balances">
        <div><p className="text-xs text-muted-foreground">Available to spend</p><p className="mt-2 break-all font-mono text-xl text-primary">{formatTestXmr(balance.available_atomic)} <span className="text-sm">test XMR</span></p></div>
        <div><p className="text-xs text-muted-foreground">Market hold</p><p className="mt-2 break-all font-mono text-xl">{formatTestXmr(balance.market_hold_atomic)} <span className="text-sm">test XMR</span></p></div>
        <div><p className="text-xs text-muted-foreground">Escrow hold</p><p className="mt-2 break-all font-mono text-xl">{formatTestXmr(balance.escrow_hold_atomic)} <span className="text-sm">test XMR</span></p></div>
      </section>
      <section className="mt-10 border-y border-border py-6">
        <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="flex items-center gap-2 font-display text-xl"><Wallet className="h-5 w-5 text-primary" />Your deposit address</h2><span className="text-sm text-muted-foreground">{data.configured ? "Wallet connection configured" : "Wallet not connected"}</span></div>
        {data.account ? <div className="mt-5 flex items-start gap-3"><code className="min-w-0 flex-1 break-all font-mono text-sm leading-6">{data.account.address}</code><Button size="icon" variant="outline" aria-label={copied ? "Address copied" : "Copy deposit address"} title={copied ? "Address copied" : "Copy deposit address"} onClick={copyAddress}><Copy className="h-4 w-4" /></Button></div> : <p className="mt-5 text-sm text-muted-foreground">{data.configured ? "No testnet deposit address assigned yet." : "Awaiting the TRS self-hosted testnet wallet."}</p>}
        <div className="mt-5 flex flex-wrap items-center gap-4"><Button disabled={busy || !data.configured} onClick={checkDeposits}><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} />{busy ? "Checking…" : data.account ? "Check confirmations" : "Create testnet address"}</Button><p className="text-xs text-muted-foreground">{data.account?.last_checked_at ? `Last checked ${new Date(data.account.last_checked_at).toLocaleString()}` : "No wallet checks yet"}</p></div>
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        {copied && <p role="status" className="mt-3 text-xs text-primary">Address copied.</p>}
      </section>
      <section className="grid grid-cols-1 gap-6 border-b border-border py-7 sm:grid-cols-3">
        <div><p className="text-xs text-muted-foreground">Confirmed deposits · latest 100</p><p className="mt-2 break-all font-mono text-xl">{formatTestXmr(confirmed.toString())} <span className="text-sm text-primary">test XMR</span></p></div>
        <div><p className="text-xs text-muted-foreground">Pending / locked · latest 100</p><p className="mt-2 break-all font-mono text-xl">{formatTestXmr(pending.toString())} <span className="text-sm text-primary">test XMR</span></p></div>
        <div><p className="text-xs text-muted-foreground">Confirmation target</p><p className="mt-2 font-mono text-xl">{TESTNET_CONFIRMATIONS} blocks</p><p className="mt-1 text-xs text-muted-foreground">Additional unlock restrictions still apply.</p></div>
      </section>
      <section className="py-8"><h2 className="font-display text-xl">Deposit activity</h2>{data.deposits.length === 0 ? <p className="mt-5 text-sm text-muted-foreground">No testnet deposits recorded.</p> : <ul className="mt-5 divide-y divide-border">{data.deposits.map(deposit => <li key={deposit.txid} className="py-5"><div className="flex flex-wrap justify-between gap-3"><span className="break-all font-mono text-sm">{formatTestXmr(deposit.amount_atomic)} test XMR</span><span className="text-sm capitalize text-primary">{deposit.status} · {deposit.confirmations}/{TESTNET_CONFIRMATIONS} confirmations</span></div><p className="mt-3 break-all font-mono text-xs text-muted-foreground">{deposit.txid}</p></li>)}</ul>}</section>
    </main>
  </AccountFrame>;
}