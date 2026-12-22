import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarClock, Gift, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { MarketSelect } from "@/components/market/market-select";
import { eventKindLabels, eventKinds, eventSettingsProblem, raffleCountdown, saveStoreEvent, storeEventOptions, ticketRuleLabels, ticketRules, toLocalInput, type EventKind, type TicketRule } from "@/lib/store-events";
import { formatUsd, parseCents } from "@/lib/market-math";

function Countdown({ drawAt }: { drawAt: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  const left = raffleCountdown(drawAt, now);
  if (!left) return <p className="mt-1 font-display text-2xl font-semibold">Drawing soon</p>;
  const parts: [number, string][] = [[left.days, "days"], [left.hours, "hrs"], [left.minutes, "min"], [left.seconds, "sec"]];
  return <div role="timer" aria-label={`${left.days} days, ${left.hours} hours, ${left.minutes} minutes until the raffle`} className="mt-2 grid grid-cols-4 gap-2 text-center">
    {parts.map(([value, label]) => <div key={label} className="rounded-md border border-border py-2"><p className="font-display text-2xl font-semibold tabular-nums">{String(value).padStart(2, "0")}</p><p className="font-mono text-[10px] uppercase text-muted-foreground">{label}</p></div>)}
  </div>;
}

/** The Events section customers see on a shop; renders nothing while the vendor has it switched off. */
export function StoreEventsView({ vendorId }: { vendorId: string }) {
  const { data: event } = useQuery(storeEventOptions(vendorId));
  if (!event?.enabled) return null;
  return <section aria-labelledby="store-events" className="mt-10 rounded-lg border border-primary/60 p-5">
    <h2 id="store-events" className="font-mono text-xs uppercase text-primary">Events</h2>
    {event.kind === "raffle" ? <>
      <p className="mt-3 flex items-center gap-2 font-display text-2xl font-semibold"><Ticket className="h-5 w-5 text-primary" aria-hidden />Raffle</p>
      <p className="mt-1 text-sm text-muted-foreground">{event.ticketRule === "amount" && event.ticketAmountCents ? `Every ${formatUsd(event.ticketAmountCents)} you spend on items in an order earns a raffle ticket with its own random number.` : "Every order from this store earns a raffle ticket with its own random number."}</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div><p className="font-mono text-xs uppercase text-muted-foreground">Tickets given out</p><p className="mt-1 font-display text-4xl font-semibold tabular-nums">{event.ticketCount}</p></div>
        <div><p className="font-mono text-xs uppercase text-muted-foreground">Raffle held in</p>{event.drawAt ? <><Countdown drawAt={event.drawAt} /><p className="mt-2 text-xs text-muted-foreground">{new Date(event.drawAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p></> : null}</div>
      </div>
      {event.myTickets.length ? <div className="mt-5"><p className="font-mono text-xs uppercase text-muted-foreground">Your tickets</p>
        <ul className="mt-2 flex flex-wrap gap-2">{event.myTickets.map((n) => <li key={n} className="rounded-full border border-primary px-3 py-1 font-mono text-sm">#{n}</li>)}</ul></div> : null}
    </> : <>
      <p className="mt-3 flex items-center gap-2 font-display text-2xl font-semibold"><Gift className="h-5 w-5 text-primary" aria-hidden />Giveaway</p>
      <p className="mt-1 text-sm text-muted-foreground">This store is running a giveaway. Details will be posted here.</p>
    </>}
  </section>;
}

/** The vendor's own Events settings on My store. */
export function StoreEventsForm({ vendorId }: { vendorId: string }) {
  const queryClient = useQueryClient();
  const { data: saved } = useSuspenseQuery(storeEventOptions(vendorId));
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [kind, setKind] = useState<EventKind>(saved?.kind ?? "raffle");
  const [drawLocal, setDrawLocal] = useState(toLocalInput(saved?.drawAt ?? null));
  const [rule, setRule] = useState<TicketRule>(saved?.ticketRule ?? "order");
  const [amount, setAmount] = useState(saved?.ticketAmountCents ? (saved.ticketAmountCents / 100).toFixed(2) : "");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(""); setErr("");
    const parsed = drawLocal ? new Date(drawLocal) : null;
    const settings = { enabled, kind, drawAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null, ticketRule: rule, ticketAmountCents: rule === "amount" ? parseCents(amount) : null };
    const problem = eventSettingsProblem(settings, new Date());
    if (problem) { setErr(problem); return; }
    setBusy(true);
    try {
      await saveStoreEvent(vendorId, settings);
      await queryClient.invalidateQueries({ queryKey: ["market", "store-event", vendorId] });
      setMsg(enabled ? "Events saved. Customers can see the section on your store." : "Events saved. The section is hidden from customers.");
    } catch (error) { setErr(error instanceof Error ? error.message : "Your event settings could not be saved."); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save} className="mt-12 space-y-5 border-t border-border pt-8">
    <h2 className="flex items-center gap-2 font-display text-2xl"><CalendarClock className="h-5 w-5 text-primary" aria-hidden /> Events</h2>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <label htmlFor="events-on" className="text-sm">Show the Events section on my store<span className="block text-xs text-muted-foreground">Off hides it from customers completely.</span></label>
      <Switch id="events-on" checked={enabled} onCheckedChange={setEnabled} />
    </div>
    <div className="max-w-xs"><p className="mb-2 text-sm">Event type</p><MarketSelect label="Event type" value={kind} onChange={(value) => { const next = eventKinds.find((k) => k === value); if (next) setKind(next); }} options={eventKinds.map((value) => ({ value, label: eventKindLabels[value] }))} /></div>
    {kind === "raffle" ? <>
      <div><label htmlFor="raffle-date" className="text-sm">Raffle date and time</label><Input id="raffle-date" type="datetime-local" value={drawLocal} onChange={(e) => setDrawLocal(e.target.value)} className="mt-2 max-w-xs" />
        <p className="mt-1 text-xs text-muted-foreground">Orders placed while Events is on and before this time earn tickets with random numbers. Cancelled orders lose their tickets.</p></div>
      <div className="max-w-xs"><p className="mb-2 text-sm">How tickets are earned</p><MarketSelect label="How tickets are earned" value={rule} onChange={(value) => { const next = ticketRules.find((r) => r === value); if (next) setRule(next); }} options={ticketRules.map((value) => ({ value, label: ticketRuleLabels[value] }))} /></div>
      {rule === "amount" ? <div><label htmlFor="ticket-amount" className="text-sm">Amount that earns one ticket (USD)</label><Input id="ticket-amount" inputMode="decimal" placeholder="25.00" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-2 max-w-40" />
        <p className="mt-1 text-xs text-muted-foreground">Counts the items in an order, not shipping. An order below this amount earns no ticket.</p></div> : null}
      {saved ? <p className="text-sm">Tickets given out so far: <span className="font-semibold tabular-nums">{saved.ticketCount}</span></p> : null}
    </> : <p className="text-sm text-muted-foreground">Customers will see that a giveaway is running. More giveaway options are coming.</p>}
    {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
    <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save events"}</Button>
  </form>;
}
