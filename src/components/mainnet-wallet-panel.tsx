import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mainnetWalletOptions, mainnetXmrBalanceOptions } from "@/lib/monero-mainnet-queries";
import { refreshMainnetDeposits } from "@/lib/monero-mainnet.functions";
import { formatMainnetXmr, MAINNET_CONFIRMATIONS } from "@/lib/monero-mainnet";

export function MainnetWalletPanel() {
  const { data } = useSuspenseQuery(mainnetWalletOptions);
  const { data: balance } = useSuspenseQuery(mainnetXmrBalanceOptions);
  const queryClient = useQueryClient();
  const refresh = useServerFn(refreshMainnetDeposits);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const confirmed = data.deposits.filter(d => d.status === "confirmed").reduce((sum, d) => sum + BigInt(d.amount_atomic), 0n);
  const pending = data.deposits.filter(d => ["pending", "confirming", "locked"].includes(d.status)).reduce((sum, d) => sum + BigInt(d.amount_atomic), 0n);

  async function checkDeposits() {
    setBusy(true); setError("");
    try {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: mainnetWalletOptions.queryKey });
      await queryClient.invalidateQueries({ queryKey: mainnetXmrBalanceOptions.queryKey });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The real-XMR wallet could not be checked."); }
    finally { setBusy(false); }
  }

  async function copyAddress() {
    if (!data.account) return;
    try { await navigator.clipboard.writeText(data.account.address); setCopied(true); }
    catch { setError("The address could not be copied. Select it to copy manually."); }
  }

  return <section aria-label="Real Monero wallet" className="mt-8 border border-primary/40 bg-card/40 p-5 md:p-7">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="font-mono text-xs uppercase text-primary">Mainnet · Real funds</p><h2 className="mt-2 flex items-center gap-2 font-display text-2xl"><Wallet className="text-primary" />Your real-XMR wallet</h2></div>
      <span className="flex items-center gap-2 border border-primary px-3 py-2 font-mono text-xs text-primary"><ShieldCheck className="size-4" />REAL XMR</span>
    </div>
    <p className="mt-4 border-l-2 border-destructive pl-4 text-sm leading-6 text-muted-foreground"><strong className="text-foreground">Use Monero mainnet only.</strong> Send only real XMR you intend to use on TRS. This address is separate from the testnet wallet below. Buyers pay all network fees through the checkout reserve; unused reserve returns with final settlement.</p>
    <div className="mt-6 grid gap-5 border-y border-border py-6 sm:grid-cols-3" aria-label="Real-XMR order balances">
      <div><p className="text-xs text-muted-foreground">Available to spend</p><p className="mt-2 break-all font-mono text-xl text-primary">{formatMainnetXmr(balance.available_atomic)} <span className="text-sm">XMR</span></p></div>
      <div><p className="text-xs text-muted-foreground">Market hold</p><p className="mt-2 break-all font-mono text-xl">{formatMainnetXmr(balance.market_hold_atomic)} <span className="text-sm">XMR</span></p></div>
      <div><p className="text-xs text-muted-foreground">Escrow hold</p><p className="mt-2 break-all font-mono text-xl">{formatMainnetXmr(balance.escrow_hold_atomic)} <span className="text-sm">XMR</span></p></div>
    </div>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4"><h3 className="font-display text-xl">Mainnet deposit address</h3><span className="text-sm text-muted-foreground">{data.configured ? "Secure wallet connection configured" : "Wallet not connected"}</span></div>
    {data.account ? <div className="mt-4 flex items-start gap-3"><code className="min-w-0 flex-1 break-all font-mono text-sm leading-6">{data.account.address}</code><Button size="icon" variant="outline" aria-label={copied ? "Mainnet address copied" : "Copy mainnet deposit address"} title={copied ? "Mainnet address copied" : "Copy mainnet deposit address"} onClick={copyAddress}><Copy className="size-4" /></Button></div> : <p className="mt-4 text-sm text-muted-foreground">{data.configured ? "Create your dedicated mainnet deposit address before sending XMR." : "The owner-operated mainnet wallet has not been connected yet."}</p>}
    <div className="mt-5 flex flex-wrap items-center gap-4"><Button disabled={busy || !data.configured} onClick={checkDeposits}><RefreshCw className={`size-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} />{busy ? "Checking…" : data.account ? "Check real deposits" : "Create mainnet address"}</Button><p className="text-xs text-muted-foreground">{data.account?.last_checked_at ? `Last checked ${new Date(data.account.last_checked_at).toLocaleString()}` : "No mainnet wallet checks yet"}</p></div>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    {copied && <p role="status" className="mt-3 text-xs text-primary">Mainnet address copied.</p>}
    <div className="mt-7 grid gap-5 border-t border-border pt-6 sm:grid-cols-3">
      <div><p className="text-xs text-muted-foreground">Confirmed deposits · latest 100</p><p className="mt-2 break-all font-mono text-lg">{formatMainnetXmr(confirmed.toString())} <span className="text-sm text-primary">XMR</span></p></div>
      <div><p className="text-xs text-muted-foreground">Pending / locked · latest 100</p><p className="mt-2 break-all font-mono text-lg">{formatMainnetXmr(pending.toString())} <span className="text-sm text-primary">XMR</span></p></div>
      <div><p className="text-xs text-muted-foreground">Confirmation target</p><p className="mt-2 font-mono text-lg">{MAINNET_CONFIRMATIONS} blocks</p><p className="mt-1 text-xs text-muted-foreground">Additional unlock restrictions still apply.</p></div>
    </div>
    <div className="mt-7 border-t border-border pt-6"><h3 className="font-display text-xl">Real-XMR deposit activity</h3>{data.deposits.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No mainnet deposits recorded.</p> : <ul className="mt-4 divide-y divide-border">{data.deposits.map(deposit => <li key={deposit.txid} className="py-4"><div className="flex flex-wrap justify-between gap-3"><span className="break-all font-mono text-sm">{formatMainnetXmr(deposit.amount_atomic)} XMR</span><span className="text-sm capitalize text-primary">{deposit.status} · {deposit.confirmations}/{MAINNET_CONFIRMATIONS} confirmations</span></div><p className="mt-2 break-all font-mono text-xs text-muted-foreground">{deposit.txid}</p></li>)}</ul>}</div>
  </section>;
}
