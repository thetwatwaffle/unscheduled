import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Save, Undo2 } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { myAccountOptions } from "@/lib/account-queries";
import { benefitsOptions } from "@/lib/member-feedback";
import { membershipTiers, type MembershipTierId } from "@/lib/membership-tiers";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin/membership-benefits")({
 head: () => ({ meta: [{ title: "Tier Benefits — TRS Administration" }, { name: "description", content: "Private administration of proposed TRS membership benefits." }, { property: "og:title", content: "TRS Tier Benefits" }, { property: "og:description", content: "Manage proposed membership benefits." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
 loader: async ({ context }) => { const account = await context.queryClient.ensureQueryData(myAccountOptions); if (!account.isAdmin) throw redirect({ to: "/vault" }); await context.queryClient.ensureQueryData(benefitsOptions); },
 component: BenefitsPage,
});
function BenefitsPage() {
 const { data } = useSuspenseQuery(benefitsOptions);
 return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12"><p className="font-mono text-xs uppercase text-primary">Administration</p><h1 className="mt-3 font-display text-4xl font-semibold">Membership benefits</h1><p className="mt-4 text-sm leading-6 text-muted-foreground">Proposed benefits only. Paid memberships remain inactive; saving these lists does not change account access. Set access separately in Membership access.</p><div className="mt-8 grid gap-5 md:grid-cols-2">{membershipTiers.map(tier => <BenefitEditor key={tier.id} tier={tier.id} name={tier.name} saved={data.find(row => row.tier === tier.id)?.benefits ?? []} />)}</div></main></AccountFrame>;
}
function BenefitEditor({ tier, name, saved }: { tier: MembershipTierId; name: string; saved: string[] }) {
 const client = useQueryClient();
 const [text, setText] = useState(saved.join("\n"));
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 async function save() {
  const benefits = text.split("\n").map(s => s.trim()).filter(Boolean);
  if (benefits.length > 30) { setError("Use up to 30 benefits per tier."); return; }
  setBusy(true); setError("");
  try {
   const { data: auth } = await supabase.auth.getUser();
   if (!auth.user) throw new Error("Please sign in again.");
   const result = await supabase.from("membership_benefits").update({ benefits, updated_by: auth.user.id, updated_at: new Date().toISOString() }).eq("tier", tier).select("tier").single();
   if (result.error) throw new Error("Benefits could not be saved.");
   await client.invalidateQueries({ queryKey: ["membership-benefits"] });
  } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); } finally { setBusy(false); }
 }
 return <section className="border-t border-border pt-5"><h2 className="font-display text-2xl">{name}</h2><label className="mt-4 block text-sm" htmlFor={`benefits-${tier}`}>Proposed benefits — one per line</label><Textarea id={`benefits-${tier}`} rows={7} maxLength={12000} className="mt-2" value={text} onChange={e => setText(e.target.value)} /><div className="mt-4 flex gap-2"><Button disabled={busy || text === saved.join("\n")} onClick={() => void save()}><Save />{busy ? "Saving…" : "Save benefits"}</Button><Button variant="outline" disabled={busy} onClick={() => { setText(saved.join("\n")); setError(""); }}><Undo2 />Discard</Button></div>{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}</section>;
}
