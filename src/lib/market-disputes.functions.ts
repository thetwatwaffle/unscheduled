import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DISPUTE_LOSS_BAN_THRESHOLD } from "./market-orders";

type ResolveDisputeInput = { orderId: string; winner: "buyer" | "vendor"; resolution: string };

export const resolveTestXmrDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: ResolveDisputeInput) => {
    if (!/^[0-9a-f-]{36}$/i.test(input.orderId) || !["buyer", "vendor"].includes(input.winner)) throw new Error("Invalid dispute decision.");
    if (input.resolution.trim().length < 10 || input.resolution.trim().length > 2000) throw new Error("Explain the decision in 10 to 2000 characters.");
    return input;
  })
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: active, error: activeError } = await context.supabase.rpc("member_session_active");
    const { data: admin, error: adminError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (activeError || adminError || !active || !admin) throw new Error("Admin access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("resolve_test_xmr_dispute", {
      _order_id: data.orderId,
      _winner: data.winner,
      _resolution: data.resolution,
      _admin_id: context.userId,
    }).single();
    if (error || !result) {
      if (error?.code === "P0001") throw new Error(error.message);
      throw new Error("The dispute could not be resolved. No decision was saved.");
    }
    if (result.loss_count < DISPUTE_LOSS_BAN_THRESHOLD) {
      return { success: true, message: `Dispute awarded to the ${data.winner}. The loser now has ${result.loss_count} dispute ${result.loss_count === 1 ? "loss" : "losses"}.` };
    }
    const { permanentlyBanMember } = await import("./account-ban.server");
    const ban = await permanentlyBanMember(result.loser_id, context.userId);
    return {
      success: ban.success,
      message: ban.success
        ? `Dispute awarded to the ${data.winner}. Third dispute loss recorded; the losing account was permanently banned.`
        : `Dispute awarded to the ${data.winner}. Third loss recorded and website access is blocked, but permanent deletion needs retrying from Moderation.`,
    };
  });
