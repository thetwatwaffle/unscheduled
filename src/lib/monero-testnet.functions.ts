import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeTestnetSnapshot, validateTestnetIdentity } from "./monero-testnet";
import { callTestnetBridge, testnetBridgeConfigured } from "./monero-testnet.server";

export const getTestnetWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("An active member session is required.");
    const { data: escrowAllowed, error: escrowAccessError } = await context.supabase.rpc("member_has_feature_access", { _user_id: context.userId, _feature: "escrow" });
    if (escrowAccessError || !escrowAllowed) throw new Error("Your membership does not include testnet deposits.");
    const [account, deposits] = await Promise.all([
      context.supabase.from("monero_testnet_accounts").select("address,wallet_address,address_index,last_checked_at,chain_height").eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("monero_testnet_deposits").select("txid,amount_atomic,confirmations,status,block_height,observed_at").eq("user_id", context.userId).order("observed_at", { ascending: false }).limit(100),
    ]);
    if (account.error || deposits.error) throw new Error("Your testnet deposits could not be loaded.");
    return { configured: testnetBridgeConfigured(), account: account.data, deposits: deposits.data };
  });

export const refreshTestnetDeposits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    if (activeError || !active) throw new Error("An active member session is required.");
    const { data: escrowAllowed, error: escrowAccessError } = await context.supabase.rpc("member_has_feature_access", { _user_id: context.userId, _feature: "escrow" });
    if (escrowAccessError || !escrowAllowed) throw new Error("Your membership does not include testnet deposits.");
    if (!testnetBridgeConfigured()) throw new Error("The self-hosted testnet wallet is not connected yet.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error: limitError } = await supabaseAdmin.rpc("allow_monero_testnet_request", { _user_id: context.userId });
    if (limitError || !allowed) throw new Error("Please wait a few minutes before checking deposits again.");
    const stored = await context.supabase.from("monero_testnet_accounts").select("address,wallet_address,address_index").eq("user_id", context.userId).maybeSingle();
    if (stored.error) throw new Error("Your testnet address could not be loaded.");
    let account = stored.data;
    if (!account) {
      const identity = validateTestnetIdentity(await callTestnetBridge("ensure_deposit_address", context.userId));
      // Bridge labels make provisioning idempotent even if the HTTP response or insert is retried.
      const inserted = await supabaseAdmin.from("monero_testnet_accounts").insert({ user_id: context.userId, ...identity });
      if (inserted.error && inserted.error.code !== "23505") throw new Error("Your testnet address could not be saved.");
      const winner = await context.supabase.from("monero_testnet_accounts").select("address,wallet_address,address_index").eq("user_id", context.userId).single();
      if (winner.error || !winner.data || winner.data.address !== identity.address || winner.data.wallet_address !== identity.wallet_address) throw new Error("Your testnet wallet connection changed. Contact the admin.");
      account = winner.data;
    }
    const observedAt = new Date().toISOString();
    const snapshot = normalizeTestnetSnapshot(await callTestnetBridge("deposit_snapshot", context.userId), account);
    const { error } = await supabaseAdmin.rpc("reconcile_monero_testnet_deposits", {
      _user_id: context.userId, _wallet_address: account.wallet_address, _height: snapshot.height,
      _observed_at: observedAt, _deposits: snapshot.deposits,
    });
    if (error) throw new Error("Deposit tracking could not be updated. Please retry.");
    return { ok: true };
  });