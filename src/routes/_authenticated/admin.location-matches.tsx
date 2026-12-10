import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Lock, LockOpen, MapPinned } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { myAccountOptions } from "@/lib/account-queries";
import { matchBadge, stationAddress } from "@/lib/location-failsafe";
import { dismissLocationMatch, markLocationFalsePositive, removeLocationFalsePositive, setSiteLockdown } from "@/lib/location-failsafe.functions";
import { locationMatchOverviewOptions } from "@/lib/location-failsafe-queries";

export const Route = createFileRoute("/_authenticated/admin/location-matches")({
  head: () => ({ meta: [
    { title: "Location Matches — TRS Administration" },
    { name: "description", content: "Private review of login location matches and site lockdown." },
    { property: "og:title", content: "TRS Location Matches" },
    { property: "og:description", content: "Private review of login location matches." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(locationMatchOverviewOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-4xl px-5 py-16">Location matches could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: LocationMatchesPage,
});

function LocationMatchesPage() {
  const { data } = useSuspenseQuery(locationMatchOverviewOptions);
  const client = useQueryClient();
  const refresh = async () => { await Promise.all([client.invalidateQueries({ queryKey: ["location-match-overview"] }), client.invalidateQueries({ queryKey: ["location-match-alerts"] })]); };
  const lockdownFn = useServerFn(setSiteLockdown); const markFn = useServerFn(markLocationFalsePositive);
  const removeFn = useServerFn(removeLocationFalsePositive); const dismissFn = useServerFn(dismissLocationMatch);
  const [confirm, setConfirm] = useState<"on" | "off" | null>(null);
  const [marking, setMarking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  const fail = () => setNotice("That change could not be saved. Please try again.");
  const lockdown = useMutation({ mutationFn: (locked: boolean) => lockdownFn({ data: { locked } }), onSuccess: async (result) => { setNotice(result.locked ? "Lockdown is on." : "Lockdown is off."); await refresh(); }, onError: fail });
  const mark = useMutation({ mutationFn: (input: { eventId: string; note: string }) => markFn({ data: input.note.trim() ? { eventId: input.eventId, note: input.note } : { eventId: input.eventId } }), onSuccess: async (result) => { setNotice(result.message); setMarking(null); setNote(""); await refresh(); }, onError: fail });
  const remove = useMutation({ mutationFn: (id: string) => removeFn({ data: { id } }), onSuccess: async () => { setNotice("False positive removed."); await refresh(); }, onError: fail });
  const dismiss = useMutation({ mutationFn: (id: string) => dismissFn({ data: { id } }), onSuccess: refresh, onError: fail });

  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Administration · Account security</p>
    <h1 className="mt-3 flex items-center gap-3 font-display text-3xl font-semibold"><MapPinned className="size-8 shrink-0" />Location matches</h1>
    <p className="mt-4 text-sm leading-6 text-muted-foreground">Members share their location once while logging in. A login within 500 ft of a listed police station locks the member portal and is recorded here. Only the station's details are kept — never the member's position.</p>

    <section className="mt-8 border border-border p-5">
      <h2 className="flex items-center gap-2 font-display text-xl">{data.locked ? <Lock className="shrink-0 text-destructive" /> : <LockOpen className="shrink-0 text-primary" />}Lockdown is {data.locked ? "ON" : "off"}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{data.locked ? "Everyone except the Admin account is signed out and cannot log in." : "Members can log in normally."}{data.changedAt ? ` Last changed ${new Date(data.changedAt).toLocaleString()}.` : ""}</p>
      <div className="mt-4">{data.locked
        ? <Button onClick={() => setConfirm("off")} disabled={lockdown.isPending}>Turn lockdown off</Button>
        : <Button variant="destructive" onClick={() => setConfirm("on")} disabled={lockdown.isPending}>Turn lockdown on</Button>}</div>
    </section>
    {notice && <p role="status" className="mt-4 text-sm text-primary">{notice}</p>}

    <h2 className="mt-10 font-display text-xl">Match events <span className="text-muted-foreground">/ {data.events.length}</span></h2>
    {data.events.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No location matches recorded.</p> :
      <ul className="mt-4 divide-y divide-border">{data.events.map((event) => {
        const badge = matchBadge(event);
        return <li key={event.id} className="space-y-2 py-5 text-sm">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <p className="min-w-0 break-words text-base font-semibold">{event.username ?? "Unknown member"}</p>
            <time className="shrink-0 text-xs text-muted-foreground">{new Date(event.created_at).toLocaleString()}</time>
          </div>
          <div className="flex flex-wrap gap-2">
            {badge && <Badge variant={event.caused_lockdown ? "destructive" : "secondary"}>{badge}</Badge>}
            {event.marked_false_positive_at && <Badge variant="outline">Marked false positive</Badge>}
            {!event.admin_dismissed_at && <Badge variant="outline">Not dismissed</Badge>}
          </div>
          <p className="break-words">{event.station_name} · {stationAddress(event)}</p>
          <p className="font-mono text-xs text-muted-foreground">Station at {event.station_latitude}, {event.station_longitude} · {Number(event.distance_ft).toFixed(0)} ft away</p>
          <div className="flex flex-wrap gap-2">
            {!event.marked_false_positive_at && !event.known_false_positive && event.station_id && <Button size="sm" variant="outline" onClick={() => { setNote(""); setMarking(event.id); }}>Mark as false positive</Button>}
            {!event.admin_dismissed_at && <Button size="sm" variant="ghost" disabled={dismiss.isPending} onClick={() => dismiss.mutate(event.id)}>Dismiss</Button>}
          </div>
        </li>;
      })}</ul>}

    <h2 className="mt-10 font-display text-xl">Known false positives <span className="text-muted-foreground">/ {data.falsePositives.length}</span></h2>
    <p className="mt-2 text-sm text-muted-foreground">These member and station pairs are still recorded when they match, but no longer lock the site.</p>
    {data.falsePositives.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">None yet.</p> :
      <ul className="mt-4 divide-y divide-border">{data.falsePositives.map((row) => <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm">
        <span className="min-w-0 break-words"><strong>{row.username}</strong> · {row.stationName}{row.stationPlace ? ` (${row.stationPlace})` : ""}
          <span className="block text-xs text-muted-foreground">{new Date(row.markedAt).toLocaleString()}{row.note ? ` · ${row.note}` : ""}</span></span>
        <Button size="sm" variant="outline" className="shrink-0" disabled={remove.isPending} onClick={() => remove.mutate(row.id)}>Remove</Button>
      </li>)}</ul>}

    <AlertDialog open={confirm !== null} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm === "off" ? "Turn lockdown off?" : "Turn lockdown on?"}</AlertDialogTitle>
          <AlertDialogDescription>{confirm === "off" ? "Members will be able to log in again. Only do this once you are satisfied the match is resolved." : "Everyone except the Admin account will be signed out and logins will be paused until you turn it off."}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => { if (confirm) lockdown.mutate(confirm === "on"); setConfirm(null); }}>{confirm === "off" ? "Turn lockdown off" : "Turn lockdown on"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Dialog open={marking !== null} onOpenChange={(open) => { if (!open) setMarking(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark as false positive</DialogTitle>
          <DialogDescription>Only do this after you have contacted the member. Future logins by this member near this station will be recorded but will not lock the site.</DialogDescription>
        </DialogHeader>
        <label htmlFor="fp-note" className="text-sm">Note (optional)</label>
        <Textarea id="fp-note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={() => setMarking(null)}>Cancel</Button>
          <Button disabled={mark.isPending} onClick={() => { if (marking) mark.mutate({ eventId: marking, note }); }}>Mark as false positive</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </main></AccountFrame>;
}
