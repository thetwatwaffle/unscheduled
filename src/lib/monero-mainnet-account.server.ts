import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizeMainnetSnapshot, validateMainnetIdentity, validateMainnetServiceAddress } from "./monero-mainnet";
import { callMainnetBridge } from "./monero-mainnet.server";

type Admin = SupabaseClient<Database>;

export async function ensureMainnetAccount(admin: Admin, userId: string) {
  const stored = await admin.from("monero_mainnet_accounts").select("address,wallet_address,address_index").eq("user_id", userId).maybeSingle();
  if (stored.error) throw new Error("A real-XMR address could not be loaded.");
  if (stored.data) return stored.data;
  const identity = validateMainnetIdentity(await callMainnetBridge("ensure_member_address", { user_id: userId }));
  const inserted = await admin.from("monero_mainnet_accounts").insert({ user_id: userId, ...identity });
  if (inserted.error && inserted.error.code !== "23505") throw new Error("A real-XMR address could not be saved.");
  const winner = await admin.from("monero_mainnet_accounts").select("address,wallet_address,address_index").eq("user_id", userId).single();
  if (winner.error || !winner.data || winner.data.address !== identity.address || winner.data.wallet_address !== identity.wallet_address) throw new Error("The real-XMR wallet connection changed. Contact the admin.");
  return winner.data;
}

/** Whether this member already opened their own real-XMR wallet. Never creates one. */
export async function hasMainnetAccount(admin: Admin, userId: string) {
  const stored = await admin.from("monero_mainnet_accounts").select("user_id").eq("user_id", userId).maybeSingle();
  if (stored.error) throw new Error("A real-XMR address could not be loaded.");
  return Boolean(stored.data);
}

export async function mainnetServiceAddress(wallet: "market" | "escrow") {
  return validateMainnetServiceAddress(await callMainnetBridge("service_address", { wallet }), wallet);
}

export async function reconcileMainnetAccount(admin: Admin, userId: string) {
  const stored = await admin.from("monero_mainnet_accounts").select("address,wallet_address,address_index").eq("user_id", userId).single();
  if (stored.error || !stored.data) throw new Error("A settlement recipient no longer has a mainnet address.");
  const snapshot = normalizeMainnetSnapshot(await callMainnetBridge("member_snapshot", { user_id: userId }), stored.data);
  const { error } = await admin.rpc("reconcile_monero_mainnet_deposits", {
    _user_id: userId, _wallet_address: stored.data.wallet_address, _height: snapshot.height,
    _observed_at: new Date().toISOString(), _deposits: snapshot.deposits,
  });
  if (error) throw new Error("A settlement recipient's confirmed deposit could not be recorded.");
}
