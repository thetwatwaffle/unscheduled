import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { featuredAssignmentsOptions, vendorsOptions } from "@/lib/market-queries";
import { currentMonthKey, monthDate, featuredSlotNumbers, slotPromotionKind, type PromotionKind } from "@/lib/market-featured";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function FeaturedManager() {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const month = monthDate(monthKey);
  return <section aria-labelledby="featured-manager-heading">
    <div className="flex flex-wrap items-end justify-between gap-5 border-b border-border pb-7">
      <div><h1 id="featured-manager-heading" className="mt-3 font-display text-4xl font-semibold">Featured vendors</h1><p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Choose up to four stores for each calendar month. Every position is selected by the Admin Team; an unassigned position stays empty.</p></div>
      <label className="text-sm">Featured month<Input aria-label="Featured month" type="month" className="mt-2" value={monthKey} onChange={(event) => setMonthKey(event.target.value)} required /></label>
    </div>
    <p className="mt-5 border-l-2 border-primary/50 pl-4 text-xs leading-5 text-muted-foreground">Positions #1 and #2 can be marked as paid or promoted by TRS. Positions #3 and #4 are always marked as promoted by TRS. These settings do not process or verify payments.</p>
    {monthKey ? <div key={month} className="mt-7 grid gap-5 lg:grid-cols-2"><SlotEditors month={month} /></div> : <p role="alert" className="mt-5 text-sm text-destructive">Choose a valid month.</p>}
  </section>;
}

function SlotEditors({ month }: { month: string }) {
  const { data: assignments } = useSuspenseQuery(featuredAssignmentsOptions(month));
  return <>{featuredSlotNumbers.map((slot) => <FeaturedSlotEditor key={slot} month={month} slot={slot} assignment={assignments.find((row) => row.slot === slot)} />)}</>;
}

function FeaturedSlotEditor({ month, slot, assignment }: { month: string; slot: number; assignment: { slot: number; vendor_id: string; promotion_kind: string } | undefined }) {
  const { data: vendors } = useSuspenseQuery(vendorsOptions);
  const client = useQueryClient();
  const [vendorId, setVendorId] = useState(assignment?.vendor_id ?? "");
  const [kind, setKind] = useState<PromotionKind>(slotPromotionKind(slot, assignment?.promotion_kind === "trs" ? "trs" : "paid"));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["market", "featured-assignments", month] }),
      client.invalidateQueries({ queryKey: ["market", "featured"] }),
    ]);
  }

  async function save() {
    if (!vendorId) return;
    setBusy(true); setMessage("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setMessage("Please sign in again."); setBusy(false); return; }
    const { error } = await supabase.from("market_featured_vendors").upsert({
      month, slot, vendor_id: vendorId, promotion_kind: slotPromotionKind(slot, kind), updated_by: auth.user.id, updated_at: new Date().toISOString(),
    }, { onConflict: "month,slot" });
    if (error) setMessage("Could not save. A vendor can occupy only one featured position each month.");
    else { setMessage("Saved for this month."); await refresh(); }
    setBusy(false);
  }

  async function clear() {
    setBusy(true); setMessage("");
    const { error } = await supabase.from("market_featured_vendors").delete().eq("month", month).eq("slot", slot);
    if (error) setMessage("Could not clear this position.");
    else { setVendorId(""); setMessage(slot === 3 ? "Position #3 will remain empty." : "Position left empty."); await refresh(); }
    setBusy(false);
  }

  return <article className="border border-border bg-card p-5">
    <h2 className="font-display text-xl">Position #{slot}</h2>
    <p className="mt-2 min-h-10 text-xs leading-5 text-muted-foreground">{slot === 1 ? "Neon-purple glow" : slot === 2 ? "Neon-pink glow" : slot === 3 ? "Neon-blue glow · TRS promotion" : "Neon-green glow · TRS promotion"}</p>
    <label className="mt-4 block text-sm">Vendor<select aria-label={`Position ${slot} vendor`} className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm" value={vendorId} disabled={busy} onChange={(event) => setVendorId(event.target.value)}>
      <option value="">Leave empty</option>{vendors.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}
    </select></label>
    {slot < 3 ? <label className="mt-4 block text-sm">Promotion label<select aria-label={`Position ${slot} promotion type`} className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm" value={kind} disabled={busy} onChange={(event) => setKind(event.target.value as PromotionKind)}><option value="paid">Paid promotion</option><option value="trs">Promoted by TRS</option></select></label> : <p className="mt-4 text-xs text-primary">*This vendor is promoted by TRS</p>}
    <div className="mt-5 flex flex-wrap gap-2"><Button disabled={busy || !vendorId} onClick={() => void save()}>{busy ? "Saving…" : "Save position"}</Button><Button variant="outline" disabled={busy || !assignment} onClick={() => void clear()}>Leave empty</Button></div>
    {message ? <p role="status" className={`mt-3 text-xs ${message.startsWith("Could not") || message.startsWith("Please") ? "text-destructive" : "text-primary"}`}>{message}</p> : null}
  </article>;
}
