import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { MAINNET_CONFIRMATIONS, validateMainnetTransfer, validateMainnetTransferStatus, type MainnetTransfer } from "./monero-mainnet";
import { callMainnetBridge } from "./monero-mainnet.server";
import { reconcileMainnetAccount } from "./monero-mainnet-account.server";

type Admin = SupabaseClient<Database>;
type TransferRow = Database["public"]["Tables"]["market_xmr_transfers"]["Row"];

function sameTransfer(row: TransferRow, transfer: MainnetTransfer) {
  if (transfer.operation_id !== row.operation_id || transfer.source !== row.source_wallet || transfer.amount_atomic !== row.amount_atomic
    || transfer.max_fee_atomic !== row.max_fee_atomic || transfer.subtract_fee_from_output !== row.subtract_fee_from_output
    || transfer.destination.kind !== "address" || transfer.destination.address !== row.destination_address) throw new Error("The wallet returned a different transfer. No new transaction was created.");
  const reserve = transfer.reserve_return;
  if ((reserve?.address ?? null) !== row.reserve_return_address || (reserve?.amount_atomic ?? null) !== row.reserve_return_amount_atomic) throw new Error("The wallet returned a different reserve refund. No new transaction was created.");
}

async function recordTransfer(admin: Admin, transfer: MainnetTransfer, relayed: boolean) {
  const { error } = await admin.rpc("record_mainnet_transfer", { _operation_id: transfer.operation_id, _txid: transfer.txid, _fee_atomic: transfer.fee_atomic, _relayed: relayed });
  if (error) throw new Error("Transfer evidence could not be saved. Retry the same order operation.");
}

async function confirmTransfer(admin: Admin, row: TransferRow) {
  const status = validateMainnetTransferStatus(await callMainnetBridge("transfer_status", { operation_id: row.operation_id }));
  sameTransfer(row, status);
  if (!status.transfer) throw new Error("The relayed transaction is not visible yet. Retry the same operation.");
  if (status.transfer.failed) throw new Error("The relayed transaction failed. Settlement is paused for administrator review; do not create a replacement.");
  const confirmations = status.transfer.confirmations;
  const unlocked = status.transfer.unlocked;
  const updated = await admin.from("market_xmr_transfers").update({ confirmations, unlocked, updated_at: new Date().toISOString() }).eq("operation_id", row.operation_id);
  if (updated.error) throw new Error("Transfer confirmations could not be recorded.");
  if (status.transfer.pending || confirmations < MAINNET_CONFIRMATIONS || !unlocked) return false;
  for (const userId of new Set([row.destination_user_id, row.reserve_return_user_id].filter((value): value is string => Boolean(value)))) {
    await reconcileMainnetAccount(admin, userId);
  }
  const { error } = await admin.rpc("confirm_mainnet_transfer", { _operation_id: row.operation_id, _confirmations: confirmations, _unlocked: unlocked });
  if (error) throw new Error("The confirmed transfer could not close this order stage. Retry the same operation.");
  return true;
}

export async function settleMainnetTransfer(admin: Admin, operationId: string) {
  const { data: row, error } = await admin.from("market_xmr_transfers").select("*").eq("operation_id", operationId).single();
  if (error || !row) throw new Error("The real-XMR transfer could not be loaded.");
  if (row.state === "confirmed") return true;
  if (row.state !== "relayed") {
    if (!row.max_fee_atomic) throw new Error("This transfer has no buyer fee cap. Settlement is paused.");
    const prepared = validateMainnetTransfer(await callMainnetBridge("prepare_transfer", {
      operation_id: row.operation_id, source: row.source_wallet, source_user_id: row.source_user_id,
      destination: { kind: "address", address: row.destination_address }, amount_atomic: row.amount_atomic,
      subtract_fee_from_output: row.subtract_fee_from_output, max_fee_atomic: row.max_fee_atomic,
      reserve_return: row.reserve_return_address && row.reserve_return_amount_atomic ? { address: row.reserve_return_address, amount_atomic: row.reserve_return_amount_atomic } : null,
    }));
    sameTransfer(row, prepared);
    await recordTransfer(admin, prepared, false);
    const relayed = validateMainnetTransfer(await callMainnetBridge("relay_transfer", { operation_id: row.operation_id }));
    sameTransfer(row, relayed);
    if (relayed.txid !== prepared.txid || relayed.fee_atomic !== prepared.fee_atomic) throw new Error("The relayed transaction changed. Settlement is paused.");
    await recordTransfer(admin, relayed, true);
  }
  return confirmTransfer(admin, { ...row, state: "relayed" });
}

export async function settleMainnetOrder(admin: Admin, orderId: string) {
  const { data: transfers, error } = await admin.from("market_xmr_transfers").select("operation_id").eq("order_id", orderId).neq("state", "confirmed").order("created_at");
  if (error) throw new Error("The order's real-XMR transfers could not be loaded.");
  let confirmed = 0;
  for (const transfer of transfers) if (await settleMainnetTransfer(admin, transfer.operation_id)) confirmed += 1;
  return { checked: transfers.length, confirmed };
}

export async function processMainnetOrderDeadlines(admin: Admin) {
  const now = new Date().toISOString();
  const [expired, finalizable, pending] = await Promise.all([
    admin.from("market_orders").select("id").eq("workflow", "mainnet_xmr").eq("status", "pending").lte("accept_deadline", now).limit(10),
    admin.from("market_orders").select("id,buyer_id").eq("workflow", "mainnet_xmr").eq("status", "escrow").lte("finalize_at", now).limit(10),
    admin.from("market_xmr_transfers").select("order_id").neq("state", "confirmed").order("created_at").limit(20),
  ]);
  if (expired.error || finalizable.error || pending.error) throw new Error("Real-XMR settlement jobs could not be loaded.");
  const orderIds = new Set(pending.data.map(row => row.order_id));
  for (const order of expired.data) {
    const { error } = await admin.rpc("cancel_mainnet_xmr_order", { _order_id: order.id });
    if (error && error.code !== "P0001") throw new Error("An expired real-XMR order could not be refunded.");
    orderIds.add(order.id);
  }
  for (const order of finalizable.data) {
    const { error } = await admin.rpc("finalize_mainnet_xmr_order", { _order_id: order.id, _actor_id: order.buyer_id, _automatic: true });
    if (error && error.code !== "P0001") throw new Error("A due real-XMR order could not be finalized.");
    orderIds.add(order.id);
  }
  let confirmed = 0;
  for (const orderId of orderIds) confirmed += (await settleMainnetOrder(admin, orderId)).confirmed;
  return { orders_checked: orderIds.size, transfers_confirmed: confirmed };
}

