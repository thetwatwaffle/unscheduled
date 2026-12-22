import { useState, type FormEvent, type FocusEvent } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useAccountSession } from "@/components/account-session";
import { useFieldAutosave } from "@/hooks/use-field-autosave";
import { AutosaveStatus } from "@/components/autosave-status";
import { formDraftOptions, writeFormDraft, clearFormDraft } from "@/lib/form-drafts";
import { HeartPulse, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { harmReductionFields, harmStatusLabels, storePoliciesOptions, termsFields, type PolicyText } from "@/lib/store-policies";

const policyDraftSchema = z.object({ harm: z.record(z.string(), z.string()), terms: z.record(z.string(), z.string()), noHarm: z.boolean(), note: z.string() });
export function StorePoliciesForm({ vendorId }: { vendorId: string }) {
  const user = useAccountSession();
  if (!user) return null;
  return <PolicyDraftLoader vendorId={vendorId} userId={user.id} />;
}
function PolicyDraftLoader({ vendorId, userId }: { vendorId: string; userId: string }) {
  const { data: draft } = useSuspenseQuery(formDraftOptions(userId, `policies:${vendorId}`));
  const parsed = policyDraftSchema.safeParse(draft["policies"]);
  return <PolicyEditor vendorId={vendorId} userId={userId} draft={parsed.success ? parsed.data : null} />;
}
function PolicyEditor({ vendorId, userId, draft }: { vendorId: string; userId: string; draft: z.infer<typeof policyDraftSchema> | null }) {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(storePoliciesOptions(vendorId));
  const [harm, setHarm] = useState<PolicyText>(draft?.harm ?? data.harm);
  const [terms, setTerms] = useState<PolicyText>(draft?.terms ?? data.terms);
  const [noHarm, setNoHarm] = useState(draft?.noHarm ?? (data.status === "exemption_pending" || data.status === "exempt"));
  const [note, setNote] = useState(draft?.note ?? data.exemptionNote);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  const formKey = `policies:${vendorId}`;
  const autosave = useFieldAutosave(async (key, value) => { await writeFormDraft(userId, formKey, key, value, queryClient); }, "Policy draft saved. Use Save store policies to publish it.");
  function autosavePolicies(event: FocusEvent<HTMLFormElement>) {
    if (!(event.target instanceof HTMLTextAreaElement)) return;
    void autosave.saveField("policies", {harm, terms, noHarm, note});
  }
  async function save(e: FormEvent) {
    e.preventDefault(); await autosave.flush(); setMsg(""); setErr("");
    if (!noHarm && !(harm["safe_use"]?.trim() && harm["emergency"]?.trim())) { setErr("Fill in the two starred harm reduction answers, or choose \"Harm reduction doesn't apply\"."); return; }
    setBusy(true);
    try {
    const { data: status, error } = await supabase.rpc("save_vendor_store_policies", { _harm: harm, _terms: terms, _request_exemption: noHarm, _exemption_note: note });
    setBusy(false);
    if (error) { setErr("Your store policies could not be saved."); return; }
    await clearFormDraft(userId, formKey);
    await queryClient.invalidateQueries({ queryKey: formDraftOptions(userId, formKey).queryKey });
    await queryClient.invalidateQueries({ queryKey: ["market", "store-policies", vendorId] });
    await queryClient.invalidateQueries({ queryKey: ["admin", "inbox"] });
    setMsg(status === "exemption_pending" ? "Saved. Your \"doesn't apply\" request was sent to the Admin Team." : "Store policies saved.");
    } catch { setErr("Your store policies could not be saved. Your typing is still here; please retry."); } finally { setBusy(false); }
  }

  const field = (f: { key: string; label: string; placeholder: string; required?: boolean }, values: PolicyText, set: (v: PolicyText) => void, prefix: string, purple = false) =>
    <div key={f.key}><label htmlFor={`${prefix}-${f.key}`} className="text-sm">{f.label}{f.required && <span className="text-primary"> *</span>}</label>
      <Textarea id={`${prefix}-${f.key}`} aria-required={f.required || undefined} data-outline={purple ? "purple" : undefined} rows={2} maxLength={1500} placeholder={f.placeholder} value={values[f.key] ?? ""} onChange={(e) => set({ ...values, [f.key]: e.target.value })} className="mt-2" /></div>;

  return <form onSubmit={save} onBlur={autosavePolicies} className="mt-12 space-y-8 border-t border-border pt-8">
    <p className="text-xs text-muted-foreground">Typing saves privately when you leave a text box, even before required answers are complete. Save store policies publishes your answers or sends your exemption request.</p>
    <AutosaveStatus status={autosave.status} error={autosave.error} />
    <section>
      <h2 className="flex items-center gap-2 font-display text-2xl"><HeartPulse className="h-5 w-5 text-primary" /> Harm reduction guide</h2>
      <p className="mt-2 text-sm text-muted-foreground">Required for every store. A few short answers so customers know how to stay safer with what you sell.</p>
      <p className="mt-2 font-mono text-xs uppercase text-primary">Status: {harmStatusLabels[data.status]}</p>
      {data.status === "exemption_denied" && data.reviewNote && <p className="mt-2 rounded-md border border-neon-pink/50 p-3 text-sm">Admin note: {data.reviewNote}</p>}
      <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={noHarm} onChange={(e) => setNoHarm(e.target.checked)} /> Harm reduction doesn't apply to my products</label>
      {noHarm ? <div className="mt-3"><label htmlFor="exemption-note" className="text-sm">Briefly, why not? (optional)</label>
        <Textarea id="exemption-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I only sell lab glassware" className="mt-2" />
        <p className="mt-1 text-xs text-muted-foreground">The Admin Team will review your listings and sign off.</p></div>
        : <div className="mt-4 space-y-4">{harmReductionFields.map((f) => field(f, harm, setHarm, "hr"))}</div>}
    </section>
    <section>
      <h2 className="flex items-center gap-2 font-display text-2xl"><ScrollText className="h-5 w-5 text-primary" /> Terms &amp; conditions</h2>
      <p className="mt-2 text-sm text-muted-foreground">Optional and short. What you expect from customers and what they can expect from you.</p>
      <div className="mt-4 space-y-4">{termsFields.map((f) => field(f, terms, setTerms, "tc", true))}</div>
    </section>
    {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    {msg && <p role="status" className="text-sm text-primary">{msg}</p>}
    <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save store policies"}</Button>
  </form>;
}

export function StorePoliciesView({ vendorId }: { vendorId: string }) {
  const { data } = useSuspenseQuery(storePoliciesOptions(vendorId));
  const harm = harmReductionFields.filter((f) => data.harm[f.key]);
  const terms = termsFields.filter((f) => data.terms[f.key]);
  return <div className="mt-6 grid gap-6 md:grid-cols-2">
    <section className="rounded-lg border border-border p-5">
      <h2 className="flex items-center gap-2 font-mono text-xs uppercase text-primary"><HeartPulse className="h-4 w-4" /> Harm reduction</h2>
      {data.status === "completed" && harm.length ? <dl className="mt-3 space-y-3 text-sm">{harm.map((f) => <div key={f.key}><dt className="text-muted-foreground">{f.label}</dt><dd className="mt-1 whitespace-pre-line break-words">{data.harm[f.key]}</dd></div>)}</dl>
        : <p className="mt-3 text-sm text-muted-foreground">{data.status === "exempt" ? "The Admin Team confirmed harm reduction doesn't apply to this store's products." : "This vendor hasn't published a harm reduction guide yet."}</p>}
    </section>
    <section className="rounded-lg border border-border p-5">
      <h2 className="flex items-center gap-2 font-mono text-xs uppercase text-primary"><ScrollText className="h-4 w-4" /> Terms &amp; conditions</h2>
      {terms.length ? <dl className="mt-3 space-y-3 text-sm">{terms.map((f) => <div key={f.key}><dt className="text-muted-foreground">{f.label}</dt><dd className="mt-1 whitespace-pre-line break-words">{data.terms[f.key]}</dd></div>)}</dl>
        : <p className="mt-3 text-sm text-muted-foreground">No terms listed yet.</p>}
    </section>
  </div>;
}
