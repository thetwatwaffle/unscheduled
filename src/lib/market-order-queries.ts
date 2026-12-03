import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrderItem } from "./market-queries";

type OrderRow = Database["public"]["Tables"]["market_orders"]["Row"];
type ShipmentRow = Database["public"]["Tables"]["market_order_shipments"]["Row"];
type EventRow = Database["public"]["Tables"]["market_order_events"]["Row"];
export type MainnetTransferView = Database["public"]["Tables"]["market_xmr_transfers"]["Row"];

export type MarketOrderView = Omit<OrderRow, "items"> & { items: OrderItem[]; vendorName: string };
export type ShipmentView = ShipmentRow & { evidenceUrl: string | null };

const orderColumns = "id,request_id,buyer_id,vendor_id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,payment_reference,manual_acknowledgement_at,recipient_name,shipping_address,personal_info_erased_at,created_at,workflow,status,xmr_atomic,xmr_rate_usd_cents,accept_deadline,accepted_at,shipping_deadline,escrow_at,finalize_at,extension_count,last_extended_at,completed_at,closed_at,close_reason,disputed_at,dispute_reason,dispute_resolved_at,dispute_resolved_by,dispute_winner,buyer_refund_address,vendor_payout_address,network_fee_policy,network_fee_reserve_atomic,network_fee_cap_atomic,pending_close_status,vendors(name)";

function toOrderItems(value: unknown): OrderItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => item && typeof item === "object" && typeof item.product === "string" && typeof item.option === "string" && typeof item.quantity === "number" && typeof item.price_cents === "number"
    ? [{ product: item.product, option: item.option, quantity: item.quantity, price_cents: item.price_cents }]
    : []);
}

function orderView(row: OrderRow & { vendors: { name: string } | null }): MarketOrderView {
  return { ...row, items: toOrderItems(row.items), vendorName: row.vendors?.name ?? "Unknown vendor" };
}

async function processDeadlines() {
  const { error } = await supabase.rpc("process_test_xmr_order_deadlines");
  if (error) throw new Error("Order deadlines could not be updated.");
}

async function withEvidenceUrl(shipment: ShipmentRow | null): Promise<ShipmentView | null> {
  if (!shipment) return null;
  if (!shipment.evidence_path) return { ...shipment, evidenceUrl: null };
  const { data, error } = await supabase.storage.from("order-shipping").createSignedUrl(shipment.evidence_path, 5 * 60);
  if (error) return { ...shipment, evidenceUrl: null };
  return { ...shipment, evidenceUrl: data.signedUrl };
}

export const buyerOrdersOptions = queryOptions({
  queryKey: ["market", "orders"],
  refetchInterval: 60 * 1000,
  queryFn: async (): Promise<MarketOrderView[]> => {
    await processDeadlines();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new Error("Please sign in again.");
    const { data, error } = await supabase.from("market_orders").select(orderColumns).eq("buyer_id", auth.user.id).order("created_at", { ascending: false });
    if (error) throw new Error("Orders could not be loaded.");
    return data.map(orderView);
  },
});

export const vendorWorkflowOrdersOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "vendor-workflow-orders", vendorId],
  refetchInterval: 60 * 1000,
  queryFn: async (): Promise<MarketOrderView[]> => {
    await processDeadlines();
    const { data, error } = await supabase.from("market_orders").select(orderColumns).eq("vendor_id", vendorId).order("created_at", { ascending: false });
    if (error) throw new Error("Store orders could not be loaded.");
    return data.map(orderView);
  },
});

export const adminOrdersOptions = queryOptions({
  queryKey: ["market", "admin-orders"],
  refetchInterval: 60 * 1000,
  queryFn: async (): Promise<MarketOrderView[]> => {
    await processDeadlines();
    const { data, error } = await supabase.from("market_orders").select(orderColumns).order("created_at", { ascending: false });
    if (error) throw new Error("Orders could not be loaded.");
    return data.map(orderView);
  },
});

export const orderDetailOptions = (orderId: string) => queryOptions({
  queryKey: ["market", "order", orderId],
  refetchInterval: 60 * 1000,
  queryFn: async (): Promise<{ order: MarketOrderView; events: EventRow[]; shipment: ShipmentView | null; transfers: MainnetTransferView[] } | null> => {
    await processDeadlines();
    const { data, error } = await supabase.from("market_orders").select(orderColumns).eq("id", orderId).maybeSingle();
    if (error) throw new Error("This order could not be loaded.");
    if (!data) return null;
    const [eventsResult, shipmentResult, transfersResult] = await Promise.all([
      supabase.from("market_order_events").select("id,order_id,actor_id,kind,from_status,to_status,details,created_at").eq("order_id", orderId).order("created_at"),
      supabase.from("market_order_shipments").select("*").eq("order_id", orderId).maybeSingle(),
      data.workflow === "mainnet_xmr" ? supabase.from("market_xmr_transfers").select("*").eq("order_id", orderId).order("created_at") : Promise.resolve({ data: [], error: null }),
    ]);
    if (eventsResult.error || shipmentResult.error || transfersResult.error) throw new Error("Order history could not be loaded.");
    return { order: orderView(data), events: eventsResult.data, shipment: await withEvidenceUrl(shipmentResult.data), transfers: transfersResult.data };
  },
});

export const shippingReviewOptions = queryOptions({
  queryKey: ["market", "shipping-review"],
  refetchInterval: 60 * 1000,
  queryFn: async () => {
    await processDeadlines();
    const { data, error } = await supabase.from("market_order_shipments").select("*,market_orders!inner(id,buyer_username,vendor_id,total_cents,xmr_atomic,workflow,created_at,status,vendors(name))").eq("review_status", "pending").order("submitted_at");
    if (error) throw new Error("Shipping reviews could not be loaded.");
    return Promise.all(data.map(async (row) => ({
      ...row,
      evidenceUrl: (await withEvidenceUrl(row))?.evidenceUrl ?? null,
      order: row.market_orders,
    })));
  },
});

export const myDisputeLossesOptions = queryOptions({
  queryKey: ["market", "my-dispute-losses"],
  queryFn: async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new Error("Please sign in again.");
    const { data, error } = await supabase.from("market_dispute_losses").select("id,order_id,winner_side,reason,created_at").eq("loser_id", auth.user.id).order("created_at", { ascending: false });
    if (error) throw new Error("Dispute history could not be loaded.");
    return data;
  },
});

export const testXmrBalanceOptions = queryOptions({
  queryKey: ["market", "test-xmr-balance"],
  refetchInterval: 60 * 1000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc("get_test_xmr_balance").single();
    if (error) throw new Error("Your test-XMR balance could not be loaded.");
    return data;
  },
});

export async function uploadShippingEvidence(orderId: string, file: File): Promise<string> {
  const allowed: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "application/pdf": "pdf" };
  const extension = allowed[file.type];
  if (!extension || file.size > 8 * 1024 * 1024) throw new Error("Use a PNG, JPG, WEBP or PDF under 8 MB.");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Please sign in again.");
  const path = `${auth.user.id}/${orderId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("order-shipping").upload(path, file, { contentType: file.type });
  if (error) throw new Error("The shipping evidence could not be uploaded. Please try again.");
  return path;
}
