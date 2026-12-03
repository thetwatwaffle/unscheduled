import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizeMainnetSnapshot, validateMainnetIdentity } from "./monero-mainnet";
import { callMainnetBridge, mainnetBridgeConfigured } from "./monero-mainnet.server";

async function requireMainnetAccess(context: { userId: string; supabase: SupabaseClient<Database> }) {
  const [active, access] = await Promise.all([
    context.supabase.rpc("member_session_active"),
    context.supabase.rpc("member_has_feature_access", { _user_id: context.userId, _feature: "escrow" }),
  ]);
  if (active.error || !active.data || access.error || !access.data) throw new Error("Your membership does not include XMR escrow.");
}

export const getMainnetWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    await requireMainnetAccess(context);
    const [account, deposits] = await Promise.all([
      context.supabase.from("monero_mainnet_accounts").select("address,wallet_address,address_index,last_checked_at,chain_height").eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("monero_mainnet_deposits").select("txid,amount_atomic,confirmations,status,block_height,observed_at").eq("user_id", context.userId).order("observed_at", { ascending: false }).limit(100),
    ]);
    if (account.error || deposits.error) throw new Error("Your real-XMR deposits could not be loaded.");
    return { configured: mainnetBridgeConfigured(), account: account.data, deposits: deposits.data };
  });

export const refreshMainnetDeposits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    await requireMainnetAccess(context);
    if (!mainnetBridgeConfigured()) throw new Error("The real-XMR wallet is not connected yet.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: limitError } = await supabaseAdmin.rpc("allow_monero_mainnet_request", { _user_id: context.userId });
    if (limitError || !allowed) throw new Error("Please wait a few minutes before checking deposits again.");
    const stored = await context.supabase.from("monero_mainnet_accounts").select("address,wallet_address,address_index").eq("user_id", context.userId).maybeSingle();
    if (stored.error) throw new Error("Your real-XMR address could not be loaded.");
    let account = stored.data;
    if (!account) {
      const identity = validateMainnetIdentity(await callMainnetBridge("ensure_member_address", { user_id: context.userId }));
      const inserted = await supabaseAdmin.from("monero_mainnet_accounts").insert({ user_id: context.userId, ...identity });
      if (inserted.error && inserted.error.code !== "23505") throw new Error("Your real-XMR address could not be saved.");
      const winner = await context.supabase.from("monero_mainnet_accounts").select("address,wallet_address,address_index").eq("user_id", context.userId).single();
      if (winner.error || !winner.data || winner.data.address !== identity.address || winner.data.wallet_address !== identity.wallet_address) throw new Error("Your real-XMR wallet connection changed. Contact the admin.");
      account = winner.data;
    }
    const observedAt = new Date().toISOString();
    const snapshot = normalizeMainnetSnapshot(await callMainnetBridge("member_snapshot", { user_id: context.userId }), account);
    const { error } = await supabaseAdmin.rpc("reconcile_monero_mainnet_deposits", {
      _user_id: context.userId, _wallet_address: account.wallet_address, _height: snapshot.height,
      _observed_at: observedAt, _deposits: snapshot.deposits,
    });
    if (error) throw new Error("Real-XMR deposit tracking could not be updated. Please retry.");
    return { ok: true };
  });
