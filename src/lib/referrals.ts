import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Apps a referred person can be reached on; mirrors the platform check on vendor_referrals. */
export const referralPlatforms = [
  { id: "signal", label: "Signal" }, { id: "session", label: "Session" }, { id: "discord", label: "Discord" },
  { id: "telegram", label: "Telegram" }, { id: "email", label: "Email" }, { id: "whatsapp", label: "WhatsApp" },
  { id: "instagram", label: "Instagram" }, { id: "snapchat", label: "Snapchat" }, { id: "x", label: "X (Twitter)" },
  { id: "facebook", label: "Facebook / Messenger" }, { id: "reddit", label: "Reddit" }, { id: "tiktok", label: "TikTok" },
  { id: "threema", label: "Threema" }, { id: "simplex", label: "SimpleX" }, { id: "matrix", label: "Matrix / Element" },
  { id: "wire", label: "Wire" }, { id: "phone", label: "Phone / text message" }, { id: "other", label: "Other" },
] as const;
export type ReferralPlatform = (typeof referralPlatforms)[number]["id"];
export const referralPlatformLabel = (id: string) => referralPlatforms.find((p) => p.id === id)?.label ?? "Other";
export const toReferralPlatform = (value: string): ReferralPlatform | null => referralPlatforms.find((p) => p.id === value)?.id ?? null;

export const MAX_REFERRAL_HANDLE = 100;
export const MAX_REFERRAL_REWARDS = 2000;
export const referralStatuses = ["pending", "counted", "declined"] as const;
export type ReferralStatus = (typeof referralStatuses)[number];
export const referralStatusLabels: Record<ReferralStatus, string> = { pending: "Waiting for the vendor", counted: "Verified", declined: "Not verified" };
const toStatus = (value: string): ReferralStatus => (value === "counted" || value === "declined" ? value : "pending");

/** What a member must fix before a referral can be sent; empty when it is fine. */
export function referralProblem(vendorId: string, platform: string, handle: string): string {
  if (!vendorId) return "Choose the store you are referring someone to.";
  if (!toReferralPlatform(platform)) return "Choose the app this person is on.";
  const name = handle.trim();
  if (name.length < 2) return "Enter the person's username.";
  if (name.length > MAX_REFERRAL_HANDLE) return `A username can be at most ${MAX_REFERRAL_HANDLE} characters.`;
  if (/[\r\n]/.test(name)) return "Enter one username on a single line.";
  if (platform === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name)) return "Enter a full email address.";
  return "";
}

export type ReferralStore = { vendorId: string; name: string; rewards: string };
/** Stores a member can refer someone to: referrals switched on, and never the member's own store. */
export const referableStores = (stores: ReferralStore[], myVendorId: string | null) => stores.filter((s) => s.vendorId !== myVendorId);
/** The Vault shows the Referrals button only while at least one such store exists. */
export const showReferralButton = (stores: ReferralStore[], myVendorId: string | null) => referableStores(stores, myVendorId).length > 0;

/** Stores with referrals switched on that the signed-in member is allowed to see. */
export const referralStoresOptions = queryOptions({
  queryKey: ["market", "referral-stores"],
  staleTime: 60_000,
  queryFn: async (): Promise<ReferralStore[]> => {
    const { data, error } = await supabase.from("vendor_referral_programs").select("vendor_id,rewards,vendors(name)").eq("enabled", true);
    if (error) return [];
    return data.map((row) => ({ vendorId: row.vendor_id, name: row.vendors?.name ?? "Store", rewards: row.rewards ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export type ReferralProgram = { enabled: boolean; rewards: string };
/** One store's referral settings: null when switched off (the owner always gets their settings). */
export const referralProgramOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "referral-program", vendorId],
  staleTime: 30_000,
  queryFn: async (): Promise<ReferralProgram | null> => {
    const { data, error } = await supabase.from("vendor_referral_programs").select("enabled,rewards").eq("vendor_id", vendorId).maybeSingle();
    if (error) throw new Error("Referrals could not be loaded.");
    return data ? { enabled: data.enabled, rewards: data.rewards ?? "" } : null;
  },
});

export async function saveReferralProgram(vendorId: string, program: ReferralProgram) {
  const { error } = await supabase.from("vendor_referral_programs").upsert({ vendor_id: vendorId, enabled: program.enabled, rewards: program.rewards.trim() || null }, { onConflict: "vendor_id" });
  if (error) throw new Error("Your referral settings could not be saved.");
}

export type Referral = { id: string; vendorId: string; platform: string; handle: string; status: ReferralStatus; createdAt: string; referrerName: string };
type Row = { id: string; vendor_id: string; platform: string; handle: string; status: string; created_at: string; referrer_name: string };
const toReferral = (row: Row): Referral => ({ id: row.id, vendorId: row.vendor_id, platform: row.platform, handle: row.handle, status: toStatus(row.status), createdAt: row.created_at, referrerName: row.referrer_name });
const columns = "id,vendor_id,platform,handle,status,created_at,referrer_name";

/** Referrals the signed-in member has sent, newest first. */
export const myReferralsOptions = (userId: string) => queryOptions({
  queryKey: ["market", "my-referrals", userId],
  staleTime: 30_000,
  queryFn: async (): Promise<Referral[]> => {
    const { data, error } = await supabase.from("vendor_referrals").select(columns).eq("referrer_id", userId).order("created_at", { ascending: false }).order("id").limit(200);
    if (error) throw new Error("Your referrals could not be loaded.");
    return data.map(toReferral);
  },
});

/** Referrals sent to a vendor's own store, newest first. */
export const receivedReferralsOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "received-referrals", vendorId],
  staleTime: 30_000,
  queryFn: async (): Promise<Referral[]> => {
    const { data, error } = await supabase.from("vendor_referrals").select(columns).eq("vendor_id", vendorId).order("created_at", { ascending: false }).order("id").limit(500);
    if (error) throw new Error("Referrals could not be loaded.");
    return data.map(toReferral);
  },
});

export async function sendReferral(userId: string, vendorId: string, platform: ReferralPlatform, handle: string) {
  const { error } = await supabase.from("vendor_referrals").insert({ vendor_id: vendorId, referrer_id: userId, platform, handle: handle.trim() });
  if (!error) return;
  if (error.code === "23505") throw new Error("That person has already been referred to this store.");
  if (error.message.includes("referral_limit")) throw new Error("You have reached today's limit of 20 referrals for this store. Try again tomorrow.");
  throw new Error("Your referral could not be sent. This store may have switched referrals off.");
}

export async function setReferralStatus(id: string, status: ReferralStatus) {
  const { data, error } = await supabase.from("vendor_referrals").update({ status }).eq("id", id).select("id");
  if (error || !data.length) throw new Error("That referral could not be updated.");
}

/** Verified referrals the member has earned at each store, most first. */
export function verifiedByStore(referrals: Referral[]): { vendorId: string; verified: number }[] {
  const totals = new Map<string, number>();
  for (const r of referrals) if (r.status === "counted") totals.set(r.vendorId, (totals.get(r.vendorId) ?? 0) + 1);
  return [...totals].map(([vendorId, verified]) => ({ vendorId, verified })).sort((a, b) => b.verified - a.verified);
}

/** Counted referrals per member name, most first — what a vendor checks against their rewards. */
export function countedByReferrer(referrals: Referral[]): { name: string; counted: number }[] {
  const totals = new Map<string, number>();
  for (const r of referrals) if (r.status === "counted") totals.set(r.referrerName, (totals.get(r.referrerName) ?? 0) + 1);
  return [...totals].map(([name, counted]) => ({ name, counted })).sort((a, b) => b.counted - a.counted || a.name.localeCompare(b.name));
}
