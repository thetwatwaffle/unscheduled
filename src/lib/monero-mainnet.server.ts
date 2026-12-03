import { parse } from "lossless-json";

export type MainnetBridgeMethod = "ensure_member_address" | "member_snapshot" | "service_address" | "quote_network_fee" | "prepare_transfer" | "relay_transfer" | "transfer_status";

export function mainnetBridgeConfigured() {
  return Boolean(process.env["MONERO_MAINNET_BRIDGE_URL"] && process.env["MONERO_MAINNET_BRIDGE_TOKEN"]);
}

export async function callMainnetBridge(method: MainnetBridgeMethod, payload: Record<string, unknown> = {}): Promise<unknown> {
  const endpoint = process.env["MONERO_MAINNET_BRIDGE_URL"];
  const token = process.env["MONERO_MAINNET_BRIDGE_TOKEN"];
  if (!endpoint || !token) throw new Error("The real-XMR wallet is not connected yet.");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("The real-XMR connection requires a secure endpoint.");
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(30000),
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ method, ...payload }),
    });
    if (!response.ok) throw new Error("Connection refused.");
    const text = await response.text();
    if (text.length > 8000000) throw new Error("Wallet response too large.");
    return parse(text);
  } catch {
    throw new Error("The real-XMR wallet could not be checked. No new transfer was created; retry the same operation.");
  }
}
