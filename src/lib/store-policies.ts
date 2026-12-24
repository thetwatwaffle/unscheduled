import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const harmReductionFields = [
  { key: "products", label: "Which of your products does this guide cover?", placeholder: "e.g. All listings, or just the ones in Category X" },
  { key: "safe_use", label: "How can customers use these products more safely?", placeholder: "Start low, go slow, measuring, testing, setting…" },
  { key: "risks", label: "Known risks, interactions or who should avoid them", placeholder: "Combinations to avoid, health conditions, warning signs…" },
  { key: "emergency", label: "What should someone do if something goes wrong?", placeholder: "Call emergency services, stop use, stay with someone…" },
] as const;

export const termsFields = [
  { key: "requirements", label: "What you ask of customers", placeholder: "e.g. Double-check your address, pay within 24 hours" },
  { key: "processing", label: "Processing and shipping times", placeholder: "e.g. Ships within 2 business days" },
  { key: "problems", label: "Refunds, reships and problems", placeholder: "e.g. Message me within 3 days of delivery with photos" },
  { key: "commitment", label: "Your commitment to customers", placeholder: "e.g. Honest descriptions, fair prices, replies within a day" },
] as const;

export type PolicyText = Record<string, string>;
export type HarmStatus = "missing" | "completed" | "exemption_pending" | "exempt" | "exemption_denied";

export const harmStatusLabels: Record<HarmStatus, string> = {
  missing: "Not filled in yet",
  completed: "Published",
  exemption_pending: "\"Doesn't apply\" — waiting for Admin Team review",
  exempt: "Approved by the Admin Team as not applicable",
  exemption_denied: "Sent back by the Admin Team — please fill in the guide",
};

/** Mirrors save_vendor_store_policies: the guide is optional, so any saved answer publishes it. */
export function harmStatusAfterSave(harm: PolicyText, requestExemption: boolean, previous: HarmStatus | null): HarmStatus {
  if (requestExemption) return previous === "exempt" || previous === "exemption_pending" ? previous : "exemption_pending";
  return Object.values(harm).some((answer) => answer.trim()) ? "completed" : "missing";
}

function toText(value: unknown): PolicyText {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string"));
}

export const storePoliciesOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "store-policies", vendorId],
  queryFn: async () => {
    const { data, error } = await supabase.from("vendor_store_policies").select("harm_reduction,harm_reduction_status,terms").eq("vendor_id", vendorId).maybeSingle();
    if (error) throw new Error("Store policies could not be loaded.");
    return { harm: toText(data?.harm_reduction), terms: toText(data?.terms), status: (data?.harm_reduction_status ?? "missing") as HarmStatus };
  },
});

/** The vendor's private "doesn't apply" note and the admin's reply: the database returns them only to that vendor and admins. */
export const storePolicyNotesOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "store-policies", vendorId, "notes"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("store_policy_notes", { _vendor_id: vendorId });
    if (error) throw new Error("Store policies could not be loaded.");
    return { reviewNote: data[0]?.review_note ?? "", exemptionNote: data[0]?.exemption_note ?? "" };
  },
});

export const adminInboxOptions = queryOptions({
  queryKey: ["admin", "inbox"],
  refetchInterval: 60_000,
  queryFn: async () => {
    const [exemptions, notes, shipments, disputes, feedback, locks] = await Promise.all([
      supabase.from("vendor_store_policies").select("vendor_id,requested_at,vendors(name)").eq("harm_reduction_status", "exemption_pending").order("requested_at"),
      supabase.rpc("store_policy_notes"),
      supabase.from("market_order_shipments").select("order_id", { count: "exact", head: true }).eq("review_status", "pending"),
      supabase.from("market_orders").select("id", { count: "exact", head: true }).eq("status", "disputed"),
      supabase.from("member_feedback").select("id", { count: "exact", head: true }).is("reviewed_at", null),
      supabase.from("account_panic_locks").select("id,user_id,ip,target_is_admin,locked_at").is("cleared_at", null).order("locked_at"),
    ]);
    const lockNames = locks.data?.length ? await supabase.from("profiles").select("id,display_name").in("id", locks.data.map((l) => l.user_id)) : { data: [] as { id: string; display_name: string }[] };
    if (exemptions.error || notes.error || feedback.error || locks.error) throw new Error("The inbox could not be loaded.");
    return {
      exemptions: (exemptions.data ?? []).map((e) => ({ vendorId: e.vendor_id, vendorName: e.vendors?.name ?? "Vendor", note: notes.data?.find((n) => n.vendor_id === e.vendor_id)?.exemption_note ?? "", requestedAt: e.requested_at })),
      pendingShipments: shipments.count ?? 0,
      openDisputes: disputes.count ?? 0,
      unreadFeedback: feedback.count ?? 0,
      panicLocks: (locks.data ?? []).map((l) => ({ id: l.id, name: lockNames.data?.find((p) => p.id === l.user_id)?.display_name ?? "Member", ip: l.ip ? String(l.ip) : "Unknown", adminAccount: l.target_is_admin, lockedAt: l.locked_at })),
    };
  },
});
