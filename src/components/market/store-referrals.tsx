import { useState, type FocusEvent, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CollapsibleSection } from "@/components/collapsible-section";
import { AutosaveStatus } from "@/components/autosave-status";
import { useFieldAutosave } from "@/hooks/use-field-autosave";
import { clearFormDraft, draftText, formDraftOptions, writeFormDraft } from "@/lib/form-drafts";
import { MAX_REFERRAL_REWARDS, countedByReferrer, receivedReferralsOptions, referralPlatformLabel, referralProgramOptions, referralStatusLabels, saveReferralProgram, setReferralStatus, type Referral, type ReferralStatus } from "@/lib/referrals";

const showDay = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: "medium" });

/** What customers see on a store that has referrals switched on; renders nothing otherwise. */
export function StoreReferralsView({ vendorId, ownStore }: { vendorId: string; ownStore: boolean }) {
  const { data: program } = useQuery(referralProgramOptions(vendorId));
  if (!program?.enabled) return null;
  return <section aria-labelledby="store-referrals" className="mt-10 rounded-lg border border-border p-5">
    <h2 id="store-referrals" className="font-mono text-xs uppercase text-primary">Referrals</h2>
    <p className="mt-3 whitespace-pre-line break-words text-sm">{program.rewards || "This store accepts referrals. The vendor has not posted what referrals earn yet."}</p>
    {ownStore ? null : <Link to="/market/referrals" search={{ store: vendorId }} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 font-mono text-xs font-semibold uppercase tracking-wider text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"><UserPlus className="h-4 w-4" aria-hidden />Refer someone</Link>}
  </section>;
}

function ReceivedRow({ referral, vendorId }: { referral: Referral; vendorId: string }) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (status: ReferralStatus) => setReferralStatus(referral.id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: receivedReferralsOptions(vendorId).queryKey }),
  });
  return <li className="rounded-md border border-border p-3">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0"><p className="break-all font-mono text-sm">{referral.handle}</p>
        <p className="mt-1 text-xs text-muted-foreground">{referralPlatformLabel(referral.platform)} · referred by <span className="text-foreground">{referral.referrerName || "a member"}</span> · {showDay(referral.createdAt)}</p></div>
      <span className={`shrink-0 font-mono text-[10px] uppercase ${referral.status === "counted" ? "text-primary" : "text-muted-foreground"}`}>{referral.status === "pending" ? "New" : referralStatusLabels[referral.status]}</span>
    </div>
    <div className="mt-3 flex flex-wrap gap-2">
      {referral.status !== "counted" ? <Button type="button" size="sm" disabled={change.isPending} onClick={() => change.mutate("counted")}>Verify Referral</Button> : null}
      {referral.status !== "declined" ? <Button type="button" size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate("declined")}>Not verified</Button> : null}
    </div>
    {change.isError ? <p role="alert" className="mt-2 text-sm text-destructive">{change.error.message}</p> : null}
  </li>;
}

/** The vendor's own Referrals settings and the referrals their store has received, on My store. */
export function StoreReferralsForm({ vendorId, userId }: { vendorId: string; userId: string }) {
  const queryClient = useQueryClient();
  const formKey = `referrals:${vendorId}`;
  const { data: saved } = useSuspenseQuery(referralProgramOptions(vendorId));
  const { data: draft } = useSuspenseQuery(formDraftOptions(userId, formKey));
  const { data: received } = useSuspenseQuery(receivedReferralsOptions(vendorId));
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [rewards, setRewards] = useState(draftText(draft, "rewards", saved?.rewards ?? ""));
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const autosave = useFieldAutosave(async (key, value) => { await writeFormDraft(userId, formKey, key, value, queryClient); }, "Referral draft saved. Use Save referrals to show changes to customers.");
  function autosaveRewards(event: FocusEvent<HTMLFormElement>) {
    if (event.target instanceof HTMLTextAreaElement) void autosave.saveField("rewards", rewards);
  }
  async function save(e: FormEvent) {
    e.preventDefault(); await autosave.flush(); setMsg(""); setErr("");
    if (rewards.trim().length > MAX_REFERRAL_REWARDS) { setErr(`Your referral rewards can be at most ${MAX_REFERRAL_REWARDS} characters.`); return; }
    setBusy(true);
    try {
      await saveReferralProgram(vendorId, { enabled, rewards });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: referralProgramOptions(vendorId).queryKey }),
        queryClient.invalidateQueries({ queryKey: ["market", "referral-stores"] }),
      ]);
      await clearFormDraft(userId, formKey);
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(userId, formKey).queryKey });
      setMsg(enabled ? "Referrals saved. Members can now refer people to your store." : "Referrals saved. Members can no longer refer people to your store.");
    } catch (error) { setErr(error instanceof Error ? error.message : "Your referral settings could not be saved."); }
    finally { setBusy(false); }
  }
  const totals = countedByReferrer(received);
  return <CollapsibleSection className="mt-12 border-t border-border pt-8" title="Referrals" hint={`${saved?.enabled ? "On" : "Off"} · ${received.length} received`} icon={<UserPlus className="h-5 w-5 shrink-0 text-primary" aria-hidden />}>
    <form onSubmit={save} onBlur={autosaveRewards} aria-label="Referrals" className="mt-3 space-y-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <label htmlFor="referrals-on" className="text-sm">Accept referrals for my store<span className="block text-xs text-muted-foreground">Off removes your store from the Referrals page. If no store accepts referrals, members don't see the Referrals button in the Vault.</span></label>
        <Switch id="referrals-on" checked={enabled} onCheckedChange={setEnabled} />
      </div>
      <div><label htmlFor="referral-rewards" className="text-sm">What referrals earn<span className={`ml-2 font-mono text-[10px] ${rewards.length > MAX_REFERRAL_REWARDS ? "text-destructive" : "text-muted-foreground"}`}>{rewards.length}/{MAX_REFERRAL_REWARDS}</span></label>
        <Textarea id="referral-rewards" value={rewards} onChange={(e) => setRewards(e.target.value)} rows={4} placeholder={"3 referrals = 10% off your next order\n5 referrals = free shipping\n10 referrals = a free item"} className="mt-2" />
        <p className="mt-1 text-xs text-muted-foreground">Write one reward per line. Your wording saves as a private draft when you leave the box; customers only see it after Save referrals.</p></div>
      <AutosaveStatus status={autosave.status} error={autosave.error} />
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save referrals"}</Button>
    </form>
    <h3 className="mt-8 font-mono text-xs uppercase text-primary">Referrals received / {received.length}</h3>
    {totals.length ? <ul className="mt-3 flex flex-wrap gap-2">{totals.map((t) => <li key={t.name} className="rounded-full border border-primary px-3 py-1 text-sm">{t.name || "A member"}: <span className="font-semibold tabular-nums">{t.counted}</span> verified</li>)}</ul> : null}
    {received.length ? <ul className="mt-4 space-y-3">{received.map((r) => <ReceivedRow key={r.id} referral={r} vendorId={vendorId} />)}</ul>
      : <p className="mt-3 text-sm text-muted-foreground">No referrals yet. They appear here when a member refers someone to your store.</p>}
    <p className="mt-3 text-xs text-muted-foreground">After you have invited the person and they have joined, tap Verify Referral. It is then added to the account of the member who referred them, and they can see it.</p>
  </CollapsibleSection>;
}
