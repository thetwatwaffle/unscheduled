export const ORDER_ACCEPT_HOURS = 48;
export const ORDER_SHIPPING_HOURS = 72;
export const ORDER_FINALIZE_DAYS = 5;
export const ORDER_EXTENSION_DAYS = 10;
export const ORDER_EXTENSION_LIMIT = 2;
export const ORDER_EXTENSION_WAIT_HOURS = 72;
export const DISPUTE_AFTER_EXTENSION_HOURS = 48;
export const DISPUTE_LOSS_BAN_THRESHOLD = 3;

export const testXmrOrderStatuses = ["pending", "accepted", "escrow", "disputed", "completed", "cancelled", "rejected"] as const;
export type TestXmrOrderStatus = (typeof testXmrOrderStatuses)[number];

export const orderStatusLabels: Record<string, string> = {
  manual: "Manual payment",
  funding: "Funding confirmations",
  pending: "Pending",
  accepted: "Accepted",
  escrow: "Escrow",
  disputed: "Admin dispute review",
  finalizing: "Payout processing",
  refunding: "Refund processing",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

/** Exact ceiling conversion from USD cents to atomic XMR at a trusted server quote. */
export function quoteTestXmrAtomic(totalCents: number, xmrRateUsdCents: number): string {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || !Number.isSafeInteger(xmrRateUsdCents) || xmrRateUsdCents <= 0) {
    throw new Error("A positive USD total and XMR quote are required.");
  }
  const total = BigInt(totalCents);
  const rate = BigInt(xmrRateUsdCents);
  const atomicUnit = 1000000000000n;
  return ((total * atomicUnit + rate - 1n) / rate).toString();
}

export function nextExtensionAvailableAt(escrowAt: string, lastExtendedAt: string | null): number {
  const base = new Date(lastExtendedAt ?? escrowAt).getTime();
  return base + ORDER_EXTENSION_WAIT_HOURS * 60 * 60 * 1000;
}

export function canExtendTestXmrOrder(order: {
  status: string;
  extension_count: number;
  escrow_at: string | null;
  last_extended_at: string | null;
  finalize_at: string | null;
}, now = Date.now()): boolean {
  if (order.status !== "escrow" || !order.escrow_at || !order.finalize_at) return false;
  if (order.extension_count >= ORDER_EXTENSION_LIMIT) return false;
  if (now >= new Date(order.finalize_at).getTime()) return false;
  return now >= nextExtensionAvailableAt(order.escrow_at, order.last_extended_at);
}

export function disputeAvailableAt(lastExtendedAt: string): number {
  return new Date(lastExtendedAt).getTime() + DISPUTE_AFTER_EXTENSION_HOURS * 60 * 60 * 1000;
}

export function canOpenTestXmrDispute(order: {
  status: string;
  extension_count: number;
  last_extended_at: string | null;
  finalize_at: string | null;
}, now = Date.now()): boolean {
  if (order.status !== "escrow" || order.extension_count < 1 || order.extension_count > ORDER_EXTENSION_LIMIT) return false;
  if (!order.last_extended_at || !order.finalize_at || now >= new Date(order.finalize_at).getTime()) return false;
  return now >= disputeAvailableAt(order.last_extended_at);
}

export function orderDeadline(order: {
  status: string;
  accept_deadline: string | null;
  shipping_deadline: string | null;
  finalize_at: string | null;
}): { label: string; at: string } | null {
  if (order.status === "pending" && order.accept_deadline) return { label: "Vendor response due", at: order.accept_deadline };
  if (order.status === "accepted" && order.shipping_deadline) return { label: "Shipping evidence due", at: order.shipping_deadline };
  if (order.status === "escrow" && order.finalize_at) return { label: "Auto-finalizes", at: order.finalize_at };
  return null;
}
