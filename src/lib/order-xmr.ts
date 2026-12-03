import { formatMainnetXmr } from "./monero-mainnet";
import { formatTestXmr } from "./monero-testnet";

export function formatOrderXmr(order: { workflow: string; xmr_atomic: string | null }) {
  if (!order.xmr_atomic) return null;
  return order.workflow === "mainnet_xmr" ? `${formatMainnetXmr(order.xmr_atomic)} XMR` : `${formatTestXmr(order.xmr_atomic)} test XMR`;
}

export function orderWorkflowLabel(workflow: string) {
  return workflow === "mainnet_xmr" ? "Real mainnet XMR" : workflow === "test_xmr" ? "Test XMR" : "Manual payment";
}
