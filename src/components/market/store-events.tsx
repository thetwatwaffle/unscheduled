import { useEffect, useState, type FocusEvent, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarClock, Gift, Plus, Ticket, X } from "lucide-react";
import { z } from "zod";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AutosaveStatus } from "@/components/autosave-status";
import { CollapsibleSection } from "@/components/collapsible-section";
import { MarketSelect } from "@/components/market/market-select";
import { useFieldAutosave } from "@/hooks/use-field-autosave";
import { clearFormDraft, formDraftOptions, writeFormDraft } from "@/lib/form-drafts";
import { MAX_PRIZES, cancelStoreEvent, eventKindLabels, eventKinds, eventPhase, eventSettingsProblem, eventTextLimits, raffleCountdown, saveStoreEvent, storeEventOptions, ticketRuleLabels, ticketRules, toLocalInput, type EventKind, type StoreEventView, type TicketRule } from "@/lib/store-events";
import { formatUsd, parseCents } from "@/lib/market-math";

const showDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function Countdown({ to, label, done }: { to: string; label: string; done: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  const left = raffleCountdown(to, now);
  if (!left) return <p className="mt-1 font-display text-2xl font-semibold">{done}</p>;
  const parts: [number, string][] = [[left.days, "days"], [left.hours, "hrs"], [left.minutes, "min"], [left.seconds, "sec"]];
  return <div role="timer" aria-label={`${left.days} days, ${left.hours} hours, ${left.minutes} minutes ${label}`} className="mt-2 grid grid-cols-4 gap-2 text-center">
    {parts.map(([value, unit]) => <div key={unit} className="rounded-md border border-border py-2"><p className="font-display text-2xl font-semibold tabular-nums">{String(value).padStart(2, "0")}</p><p className="font-mono text-[10px] uppercase text-muted-foreground">{unit}</p></div>)}
  </div>;
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return <div><dt className="font-mono text-xs uppercase text-muted-foreground">{title}</dt><dd className="mt-1 whitespace-pre-line break-words text-sm">{children}</dd></div>;
}

/** The dates, timer, ticket figures and vendor-written details of one event. */
function EventBody({ event, vendorId }: { event: StoreEventView; vendorId: string }) {
  const raffle = event.kind === "raffle";
  const phase = eventPhase(event, new Date());
  const Icon = raffle ? Ticket : Gift;
  const earned = event.ticketRule === "amount" && event.ticketAmountCents ? `Every ${formatUsd(event.ticketAmountCents)} you spend on items in an order earns a raffle ticket with its own random number.` : "Every order from this store earns a raffle ticket with its own random number.";
  return <>
    <p className="mt-3 flex items-center gap-2 font-display text-2xl font-semibold"><Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden /><span className="min-w-0 break-words">{event.name || (raffle ? "Raffle" : "Giveaway")}</span></p>
    <p className="mt-1 font-mono text-xs uppercase text-muted-foreground">{raffle ? "Raffle" : "Giveaway"} · {phase === "upcoming" ? "Starting soon" : phase === "ended" ? "Ended" : "Running now"}</p>
    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
      <Detail title="Start date">{event.startsAt ? showDate(event.startsAt) : "Running now"}</Detail>
      <Detail title="End date">{event.drawAt ? showDate(event.drawAt) : "To be announced"}</Detail>
    </dl>
    <div className="mt-5 grid gap-5 sm:grid-cols-2">
      {raffle ? <div><p className="font-mono text-xs uppercase text-muted-foreground">Tickets given out</p><p className="mt-1 font-display text-4xl font-semibold tabular-nums">{event.ticketCount}</p></div> : null}
      {phase === "upcoming" && event.startsAt ? <div><p className="font-mono text-xs uppercase text-muted-foreground">Starts in</p><Countdown to={event.startsAt} label="until it starts" done="Starting now" /></div>
        : event.drawAt ? <div><p className="font-mono text-xs uppercase text-muted-foreground">{raffle ? "Raffle held in" : "Ends in"}</p><Countdown to={event.drawAt} label={raffle ? "until the raffle" : "until it ends"} done={raffle ? "Drawing soon" : "Ended"} /></div> : null}
    </div>
    {event.myTickets.length ? <div className="mt-5"><p className="font-mono text-xs uppercase text-muted-foreground">Your tickets</p>
      <ul className="mt-2 flex flex-wrap gap-2">{event.myTickets.map((n) => <li key={n} className="rounded-full border border-primary px-3 py-1 font-mono text-sm">#{n}</li>)}</ul></div> : null}
    <Button asChild variant="outline" className="mt-5"><Link to="/market/$vendorId/drawing" params={{ vendorId }}>{phase === "ended" ? "See the drawing" : "Watch the drawing"}</Link></Button>
    <dl className="mt-6 space-y-4 border-t border-border pt-5">
      {raffle ? <Detail title="How tickets are earned">{earned}{phase === "upcoming" ? " Tickets are given for orders placed once the raffle starts." : ""}</Detail> : null}
      {event.howToEnter ? <Detail title="How to enter">{event.howToEnter}</Detail> : raffle ? null : <Detail title="How to enter">The vendor has not posted how to enter yet.</Detail>}
      {event.prizes.length ? <div><dt className="font-mono text-xs uppercase text-muted-foreground">Prizes</dt>
        <dd className="mt-2"><ol className="space-y-2">{event.prizes.map((prize, i) => <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 text-sm"><span className="font-mono text-xs uppercase text-primary">Prize {i + 1}</span><span className="break-words">{prize}</span></li>)}</ol></dd></div> : null}
      {event.eligibility ? <Detail title="Who can enter">{event.eligibility}</Detail> : null}
      {event.winnerNotice ? <Detail title="Winners and prize delivery">{event.winnerNotice}</Detail> : null}
      {event.otherDetails ? <Detail title="Other details">{event.otherDetails}</Detail> : null}
    </dl>
  </>;
}

/** The Events section customers see on a shop; renders nothing while the vendor has it switched off. */
export function StoreEventsView({ vendorId }: { vendorId: string }) {
  const { data: event } = useQuery(storeEventOptions(vendorId));
  if (!event?.enabled) return null;
  return <section aria-labelledby="store-events" className="mt-10 rounded-lg border border-primary/60 p-5">
    <h2 id="store-events" className="font-mono text-xs uppercase text-primary">Events</h2>
    <EventBody event={event} vendorId={vendorId} />
  </section>;
}

const detailsDraftSchema = z.object({ name: z.string(), howToEnter: z.string(), prizes: z.array(z.string()), eligibility: z.string(), winnerNotice: z.string(), otherDetails: z.string() });
const padPrizes = (prizes: string[]) => (prizes.length >= 3 ? prizes : [...prizes, ...Array.from({ length: 3 - prizes.length }, () => "")]);

function Count({ text, limit }: { text: string; limit: number }) {
  return <span className={`ml-2 font-mono text-[10px] ${text.length > limit ? "text-destructive" : "text-muted-foreground"}`}>{text.length}/{limit}</span>;
}

/** The vendor's own Events settings on My store. */
export function StoreEventsForm({ vendorId, userId }: { vendorId: string; userId: string }) {
  const queryClient = useQueryClient();
  const formKey = `events:${vendorId}`;
  const { data: saved } = useSuspenseQuery(storeEventOptions(vendorId));
  const { data: draftRows } = useSuspenseQuery(formDraftOptions(userId, formKey));
  const restored = detailsDraftSchema.safeParse(draftRows["details"]);
  const draft = restored.success ? restored.data : null;
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [kind, setKind] = useState<EventKind>(saved?.kind ?? "raffle");
  const [startLocal, setStartLocal] = useState(toLocalInput(saved?.startsAt ?? null));
  const [drawLocal, setDrawLocal] = useState(toLocalInput(saved?.drawAt ?? null));
  const [rule, setRule] = useState<TicketRule>(saved?.ticketRule ?? "order");
  const [amount, setAmount] = useState(saved?.ticketAmountCents ? (saved.ticketAmountCents / 100).toFixed(2) : "");
  const [name, setName] = useState(draft?.name ?? saved?.name ?? "");
  const [howToEnter, setHowToEnter] = useState(draft?.howToEnter ?? saved?.howToEnter ?? "");
  const [prizes, setPrizes] = useState<string[]>(padPrizes(draft?.prizes ?? saved?.prizes ?? []));
  const [eligibility, setEligibility] = useState(draft?.eligibility ?? saved?.eligibility ?? "");
  const [winnerNotice, setWinnerNotice] = useState(draft?.winnerNotice ?? saved?.winnerNotice ?? "");
  const [otherDetails, setOtherDetails] = useState(draft?.otherDetails ?? saved?.otherDetails ?? "");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [confirming, setConfirming] = useState(false);
  const raffle = kind === "raffle";

  async function cancelEvent() {
    setBusy(true); setMsg(""); setErr("");
    try {
      await cancelStoreEvent(vendorId);
      setEnabled(false);
      await queryClient.invalidateQueries({ queryKey: ["market", "store-event", vendorId] });
      setMsg("Event cancelled. It no longer shows on your store.");
    } catch (error) { setErr(error instanceof Error ? error.message : "The event could not be cancelled. Please try again."); }
    finally { setBusy(false); setConfirming(false); }
  }

  const autosave = useFieldAutosave(async (key, value) => { await writeFormDraft(userId, formKey, key, value, queryClient); }, "Event draft saved. Use Save events to show changes to customers.");
  function autosaveDetails(event: FocusEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === "text"))) return;
    if (target.id === "ticket-amount") return;
    void autosave.saveField("details", { name, howToEnter, prizes, eligibility, winnerNotice, otherDetails });
  }
  const toIso = (local: string) => { const d = local ? new Date(local) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };

  async function save(e: FormEvent) {
    e.preventDefault(); await autosave.flush(); setMsg(""); setErr("");
    const settings = { enabled, kind, drawAt: toIso(drawLocal), startsAt: toIso(startLocal), ticketRule: rule, ticketAmountCents: rule === "amount" ? parseCents(amount) : null,
      name: name.trim(), howToEnter: howToEnter.trim(), prizes: prizes.map((p) => p.trim()).filter(Boolean), eligibility: eligibility.trim(), winnerNotice: winnerNotice.trim(), otherDetails: otherDetails.trim() };
    const problem = eventSettingsProblem(settings, new Date());
    if (problem) { setErr(problem); return; }
    setBusy(true);
    try {
      await saveStoreEvent(vendorId, settings);
      await queryClient.invalidateQueries({ queryKey: ["market", "store-event", vendorId] });
      await clearFormDraft(userId, formKey);
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(userId, formKey).queryKey });
      setMsg(enabled ? "Events saved. Customers can see the section on your store." : "Events saved. The section is hidden from customers.");
    } catch (error) { setErr(error instanceof Error ? error.message : "Your event settings could not be saved."); }
    finally { setBusy(false); }
  }

  return <form onSubmit={save} onBlur={autosaveDetails} aria-label="Events" className="mt-12 border-t border-border pt-8">
    <CollapsibleSection title="Events" hint={saved?.enabled ? "On" : "Off"} icon={<CalendarClock className="h-5 w-5 shrink-0 text-primary" aria-hidden />}><div className="mt-3 space-y-5">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <label htmlFor="events-on" className="text-sm">Show the Events section on my store<span className="block text-xs text-muted-foreground">Off hides it from customers completely.</span></label>
      <Switch id="events-on" checked={enabled} onCheckedChange={setEnabled} />
    </div>
    <div className="max-w-xs"><p className="mb-2 text-sm">Event type</p><MarketSelect required label="Event type" value={kind} onChange={(value) => { const next = eventKinds.find((k) => k === value); if (next) setKind(next); }} options={eventKinds.map((value) => ({ value, label: eventKindLabels[value] }))} /></div>
    <div><label htmlFor="event-name" className="text-sm">{raffle ? "Raffle name" : "Giveaway name"}<Count text={name} limit={eventTextLimits.name} /></label>
      <Input id="event-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={raffle ? "Winter raffle" : "Holiday giveaway"} className="mt-2 max-w-md" /></div>
    <div className="grid gap-5 sm:grid-cols-2">
      <div><label htmlFor="event-start" className="text-sm">Start date and time</label><Input id="event-start" type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} className="mt-2 max-w-xs" />
        <p className="mt-1 text-xs text-muted-foreground">Leave empty to start as soon as Events is switched on.</p></div>
      <div><label htmlFor="raffle-date" className="text-sm">End date and time</label><Input id="raffle-date" aria-required={raffle || undefined} type="datetime-local" value={drawLocal} onChange={(e) => setDrawLocal(e.target.value)} className="mt-2 max-w-xs" />
        <p className="mt-1 text-xs text-muted-foreground">{raffle ? "When the raffle is held. Required for a raffle." : "Optional. Customers see a countdown when it is set."}</p></div>
    </div>
    {raffle ? <>
      <div className="max-w-xs"><p className="mb-2 text-sm">How tickets are earned</p><MarketSelect required label="How tickets are earned" value={rule} onChange={(value) => { const next = ticketRules.find((r) => r === value); if (next) setRule(next); }} options={ticketRules.map((value) => ({ value, label: ticketRuleLabels[value] }))} /></div>
      {rule === "amount" ? <div><label htmlFor="ticket-amount" className="text-sm">Amount that earns one ticket (USD)</label><Input id="ticket-amount" aria-required inputMode="decimal" placeholder="25.00" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-2 max-w-40" />
        <p className="mt-1 text-xs text-muted-foreground">Counts the items in an order, not shipping. An order below this amount earns no ticket.</p></div> : null}
      <p className="text-xs text-muted-foreground">Orders placed while Events is on, from the start date until the end date, earn tickets with random numbers. Cancelled orders lose their tickets. Customers are shown this rule automatically. You can also add members by username on the drawing machine page.</p>
      {saved ? <p className="text-sm">Tickets given out so far: <span className="font-semibold tabular-nums">{saved.ticketCount}</span></p> : null}
    </> : null}
    <div><label htmlFor="event-how" className="text-sm">How to enter<Count text={howToEnter} limit={eventTextLimits.howToEnter} /></label>
      <Textarea id="event-how" value={howToEnter} onChange={(e) => setHowToEnter(e.target.value)} rows={3} placeholder={raffle ? "Anything customers must do besides ordering, if there is anything." : "What a customer has to do to be entered."} className="mt-2" /></div>
    <fieldset><legend className="text-sm">{raffle ? "Raffle prizes" : "Giveaway prizes"}</legend>
      <ul className="mt-2 space-y-2">{prizes.map((prize, i) => <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
        <label htmlFor={`event-prize-${i}`} className="w-16 font-mono text-xs uppercase text-muted-foreground">Prize {i + 1}</label>
        <Input id={`event-prize-${i}`} aria-required type="text" value={prize} maxLength={eventTextLimits.prize} onChange={(e) => setPrizes((list) => list.map((p, n) => (n === i ? e.target.value : p)))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove prize ${i + 1}`} onClick={() => setPrizes((list) => padPrizes(list.filter((_, n) => n !== i)))}><X /></Button>
      </li>)}</ul>
      {prizes.length < MAX_PRIZES ? <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setPrizes((list) => [...list, ""])}><Plus /> Add a prize</Button> : null}
      <p className="mt-2 text-xs text-muted-foreground">Rows left empty are not shown. Up to {MAX_PRIZES} prizes.</p>
    </fieldset>
    <div><label htmlFor="event-who" className="text-sm">Who can enter<Count text={eligibility} limit={eventTextLimits.eligibility} /></label>
      <Textarea id="event-who" value={eligibility} onChange={(e) => setEligibility(e.target.value)} rows={2} placeholder="Any limits, such as one win per customer or shipping areas." className="mt-2" /></div>
    <div><label htmlFor="event-winners" className="text-sm">How winners are chosen, announced and sent their prize<Count text={winnerNotice} limit={eventTextLimits.winnerNotice} /></label>
      <Textarea id="event-winners" value={winnerNotice} onChange={(e) => setWinnerNotice(e.target.value)} rows={2} placeholder="Where you will post the winners and how long they have to claim." className="mt-2" /></div>
    <div><label htmlFor="event-other" className="text-sm">Other details<Count text={otherDetails} limit={eventTextLimits.otherDetails} /></label>
      <Textarea id="event-other" value={otherDetails} onChange={(e) => setOtherDetails(e.target.value)} rows={4} className="mt-2" /></div>
    <p className="text-xs text-muted-foreground">Your wording saves as a private draft when you leave a box. Customers only see it after Save events.</p>
    <AutosaveStatus status={autosave.status} error={autosave.error} />
    {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
    {saved && !saved.enabled && saved.cancelledAt ? <p className="text-sm text-muted-foreground">You cancelled your last event on {showDate(saved.cancelledAt)}. Switch Events on and save to start a new one.</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{busy && !confirming ? "Saving…" : "Save events"}</Button>
      {saved?.enabled ? <Button asChild type="button" variant="outline"><Link to="/market/$vendorId/drawing" params={{ vendorId }}>Open the drawing machine</Link></Button> : null}
      {saved?.enabled ? <Button type="button" variant="destructive" disabled={busy} onClick={() => setConfirming(true)}>Cancel event</Button> : null}
    </div>
    <AlertDialog open={confirming} onOpenChange={(open) => { if (!open && !busy) setConfirming(false); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle className="break-words">Cancel {saved?.name || (saved?.kind === "giveaway" ? "this giveaway" : "this raffle")}?</AlertDialogTitle>
        <AlertDialogDescription>The event ends now and disappears from your store straight away.{saved?.kind === "raffle" ? ` All ${saved.ticketCount} tickets given out for it are removed and cannot be brought back.` : ""} Your event wording is kept so you can start a new event later.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep event</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void cancelEvent(); }}>{busy ? "Cancelling…" : "Cancel event"}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    </div></CollapsibleSection>
  </form>;
}
