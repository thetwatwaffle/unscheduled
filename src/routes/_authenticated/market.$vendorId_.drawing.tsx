import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { DrawingMachine } from "@/components/market/drawing-machine";
import { MarketSelect } from "@/components/market/market-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DRAW_POLL_MS, MAX_WINNERS, addEventEntry, drawingStage, eventDrawingLiveOptions, eventDrawingOptions, removeEventEntry, runEventDraw, saveDrawRules, sphereNumbers } from "@/lib/event-drawing";

export const Route = createFileRoute("/_authenticated/market/$vendorId_/drawing")({
  head: () => ({ meta: [
    { title: "Event drawing — TRS Markets" }, { name: "description", content: "Watch a store's raffle or giveaway drawing." },
    { property: "og:title", content: "TRS Markets event drawing" }, { property: "og:description", content: "Members-only event drawing." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(eventDrawingOptions(params.vendorId)),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">The drawing could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: DrawingPage,
});

const showDate = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function DrawingPage() {
  const { vendorId } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: full } = useSuspenseQuery(eventDrawingOptions(vendorId));
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNowMs(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const [finished, setFinished] = useState(false);
  const { data: liveData, refetch } = useQuery({ ...eventDrawingLiveOptions(vendorId), enabled: full !== null, refetchInterval: finished ? false : DRAW_POLL_MS });
  // The newest answer wins; the numbered list only comes with the full one.
  const state = liveData && full && liveData.fetchedAt > full.fetchedAt ? liveData : full;
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [problem, setProblem] = useState("");

  const siteNow = nowMs + (state?.clockAhead ?? 0);
  const draws = state?.draws ?? [];
  const official = draws.filter((d) => d.official);
  const revealed = official.filter((d) => d.number !== null);
  const latest = draws[draws.length - 1] ?? null;
  const inFlight = latest !== null && Date.parse(latest.revealAt) > siteNow;
  const stage = state ? drawingStage(state.drawAt, state.winnerCount, official.length, siteNow) : "practice";
  const entries = full?.entries ?? [];
  const entryCount = state?.entryCount ?? 0;

  useEffect(() => { setFinished(stage === "complete" && !inFlight && revealed.length === official.length); }, [stage, inFlight, revealed.length, official.length]);
  // Someone was added or removed since the list was loaded.
  useEffect(() => { if (full && state && state.entryCount !== (full.entries?.length ?? 0) && state !== full) void queryClient.invalidateQueries({ queryKey: eventDrawingOptions(vendorId).queryKey }); }, [full, state, queryClient, vendorId]);
  // Ask for the number the moment the ball lands instead of waiting for the next check.
  const pendingId = latest && latest.number === null ? latest.id : null;
  const pendingAt = latest && latest.number === null ? Date.parse(latest.revealAt) - (state?.clockAhead ?? 0) : 0;
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setTimeout(() => { void refetch(); }, Math.max(0, pendingAt - Date.now()) + 700);
    return () => window.clearTimeout(timer);
  }, [pendingId, pendingAt, refetch]);

  const machineDraw = useMemo(() => (latest && state ? { id: latest.id, startMs: Date.parse(latest.startedAt) - state.clockAhead, revealMs: Date.parse(latest.revealAt) - state.clockAhead, number: latest.number } : null), [latest, state]);
  const balls = useMemo(() => sphereNumbers(entries.map((e) => e.number), revealed.flatMap((d) => (d.number === null ? [] : [d.number]))), [entries, revealed]);

  if (!state || !full) return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <Link to="/market/$vendorId" params={{ vendorId }} className="inline-flex items-center gap-2 font-mono text-xs uppercase text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to the store</Link>
    <p className="mt-8 text-muted-foreground">This store has no event running right now.</p></main></AccountFrame>;

  const giveaway = state.kind === "giveaway";
  const title = state.name || (giveaway ? "Giveaway" : "Raffle");
  const refresh = async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["market", "drawing", vendorId] }), queryClient.invalidateQueries({ queryKey: ["market", "store-event", vendorId] })]); };
  const act = async (work: () => Promise<unknown>, done?: () => void) => {
    if (busy) return;
    setBusy(true); setProblem("");
    try { await work(); done?.(); await refresh(); }
    catch (error) { setProblem(error instanceof Error ? error.message : "That did not work. Please try again."); }
    finally { setBusy(false); }
  };
  function add(event: FormEvent) {
    event.preventDefault();
    const name = username.trim(); if (!name) return;
    void act(async () => { const number = await addEventEntry(vendorId, name); toast.success(`Ticket #${number} added for ${name}.`); }, () => setUsername(""));
  }

  const secondsLeft = latest && inFlight ? Math.max(1, Math.ceil((Date.parse(latest.revealAt) - siteNow) / 1000)) : 0;
  const landedLine = latest && !inFlight ? (latest.number === null ? "The ball has landed…" : `${latest.official ? `Winner ${latest.place}` : "Practice run, this one doesn't count"}: ticket #${latest.number} · ${state.isOwner && latest.name ? latest.name : latest.label}${latest.mine ? " · that's you!" : ""}`) : "";
  const status = inFlight ? `${latest?.official ? `Drawing winner ${latest.place} of ${state.winnerCount}` : "Practice run"}: the ball is on its way, about ${secondsLeft} seconds to go.`
    : landedLine || (stage === "practice" ? (state.drawAt ? `The real drawing opens when the event ends on ${showDate(state.drawAt)}.` : "The real drawing opens once the event has an end date and it has passed.") : stage === "official" ? `Waiting for the vendor to draw winner ${official.length + 1} of ${state.winnerCount}.` : "The drawing is complete.");
  const locked = official.length > 0;
  const buttonLabel = stage === "official" ? `Draw winner ${official.length + 1} of ${state.winnerCount}` : "Test the machine";

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-10">
      <Link to="/market/$vendorId" params={{ vendorId }} className="inline-flex items-center gap-2 font-mono text-xs uppercase text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" aria-hidden /> {state.storeName ?? "Back to the store"}</Link>
      <div className="relative mt-4">
        <DrawingMachine numbers={balls} draw={machineDraw} label={`Drawing machine with ${entryCount} numbered balls. ${status}`} />
        <div className="pointer-events-none absolute inset-x-0 top-0 px-6 pt-3 text-center">
          <p className="font-mono text-xs uppercase text-primary [text-shadow:0_0_8px_var(--background)]">{giveaway ? "Giveaway drawing" : "Raffle drawing"}</p>
          <h1 className="mt-1 break-words font-display text-3xl font-semibold [text-shadow:0_0_12px_var(--background),0_0_4px_var(--background)] sm:text-4xl">{title}</h1>
        </div>
      </div>
      <p role="status" aria-live="polite" className="mt-4 text-center text-sm">{status}</p>

      {state.isOwner ? <section aria-label="Run the drawing" className="mt-6 rounded-lg border border-primary/60 p-5">
        {stage === "complete" ? <p className="text-sm">Every winner has been drawn. The results below are final.</p> : <>
          <Button type="button" size="lg" className="w-full sm:w-auto" disabled={busy || inFlight || entryCount === 0 || !state.enabled} onClick={() => void act(() => runEventDraw(vendorId))}>{inFlight ? "Ball on its way…" : buttonLabel}</Button>
          <p className="mt-2 text-xs text-muted-foreground">{!state.enabled ? "Switch Events on for your store to use the machine." : entryCount === 0 ? "Nobody is in the drawing yet." : stage === "practice" ? `Practice only: nothing is saved and customers watching see it marked as a practice run. ${state.drawAt ? `Draws count once the event ends on ${showDate(state.drawAt)}.` : "Set an end date on My store; draws count once it has passed."}` : "This is the real drawing. Each press picks one winner at random and cannot be redone."}</p>
        </>}
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div><p className="mb-2 text-sm">Number of winners</p><MarketSelect label="Number of winners" value={String(state.winnerCount)} disabled={busy || stage === "complete"}
            onChange={(value) => { const count = Number(value); if (count >= 1 && count <= MAX_WINNERS) void act(() => saveDrawRules(vendorId, { winnerCount: count })); }}
            options={Array.from({ length: MAX_WINNERS }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "1 winner" : `${i + 1} winners` }))} /></div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <label htmlFor="repeat-winners" className="text-sm">One member can win more than once<span className="block text-xs text-muted-foreground">{locked ? "Fixed, because the real drawing has started." : "Off takes a winner's other tickets out of the drawing."}</span></label>
            <Switch id="repeat-winners" checked={state.repeatWinners} disabled={busy || locked} onCheckedChange={(checked) => void act(() => saveDrawRules(vendorId, { repeatWinners: checked }))} />
          </div>
        </div>
        {locked ? null : <form onSubmit={add} className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div><label htmlFor="entry-username" className="text-sm">Add a member to the list</label>
            <Input id="entry-username" value={username} maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Their TRS username" onChange={(e) => setUsername(e.target.value)} className="mt-2" /></div>
          <Button type="submit" variant="outline" disabled={busy || !username.trim() || !state.enabled}>Add ticket</Button>
          <p className="col-span-2 text-xs text-muted-foreground">Each time you add someone they get one more ticket, and they can see it on My cart and on your store. The list closes once the first real winner is drawn.</p>
        </form>}
        {problem ? <p role="alert" className="mt-3 text-sm text-neon-pink">{problem}</p> : null}
      </section> : null}

      {revealed.length ? <section aria-labelledby="drawing-winners" className="mt-8">
        <h2 id="drawing-winners" className="flex items-center gap-2 font-display text-2xl"><Trophy className="h-5 w-5 text-gold" aria-hidden /> Winners</h2>
        <ol className="mt-3 space-y-2">{revealed.map((d) => <li key={d.id} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-md border p-3 ${d.mine ? "border-gold" : "border-border"}`}>
          <span className="font-mono text-xs uppercase text-primary">Winner {d.place}</span>
          <span className="min-w-0 break-words text-sm"><span className="font-mono">#{d.number}</span> · {state.isOwner && d.name ? d.name : d.label}{d.mine ? " · that's you!" : ""}
            {d.place && state.prizes[d.place - 1] ? <span className="block text-muted-foreground">{state.prizes[d.place - 1]}</span> : null}</span>
        </li>)}</ol>
      </section> : null}

      <section aria-labelledby="drawing-list" className="mt-8">
        <h2 id="drawing-list" className="font-display text-2xl">In the drawing <span className="font-mono text-sm text-muted-foreground">({entryCount})</span></h2>
        <p className="mt-1 text-xs text-muted-foreground">{state.isOwner ? "Only you see full usernames. Customers see the first and last letter." : "Each ball's number matches a ticket here. Names show only their first and last letter."}</p>
        {entries.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">Nobody is in the drawing yet.</p> :
          <ol className="mt-4 grid gap-x-6 sm:grid-cols-2">{entries.map((entry, i) => <li key={entry.number} className={`grid grid-cols-[2.5rem_auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border py-2 text-sm ${entry.mine ? "text-primary" : ""}`}>
            <span className="font-mono text-xs text-muted-foreground">{i + 1}.</span>
            <span className="font-mono">#{entry.number}</span>
            <span className="min-w-0 truncate">{state.isOwner && entry.name ? entry.name : entry.label}{entry.mine ? " (you)" : ""}</span>
            {state.isOwner && entry.manual && entry.id && !locked ? <Button type="button" variant="ghost" size="icon" className="size-8" disabled={busy} aria-label={`Remove ticket ${entry.number}`} onClick={() => { const id = entry.id; if (id) void act(() => removeEventEntry(id)); }}><X aria-hidden /></Button> : <span />}
          </li>)}</ol>}
      </section>
    </main>
  </AccountFrame>;
}
