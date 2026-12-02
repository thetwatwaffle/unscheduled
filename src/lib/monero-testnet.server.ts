import { parse } from "lossless-json";

export function testnetBridgeConfigured() {
  return Boolean(process.env["MONERO_TESTNET_BRIDGE_URL"] && process.env["MONERO_TESTNET_BRIDGE_TOKEN"]);
}

export async function callTestnetBridge(method: "ensure_deposit_address" | "deposit_snapshot", userId: string): Promise<unknown> {
  const endpoint = process.env["MONERO_TESTNET_BRIDGE_URL"];
  const token = process.env["MONERO_TESTNET_BRIDGE_TOKEN"];
  if (!endpoint || !token) throw new Error("The self-hosted testnet wallet is not connected yet.");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("The testnet connection requires a secure endpoint.");
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ method, user_id: userId }),
    });
    if (!response.ok) throw new Error("Connection refused.");
    const text = await response.text();
    if (text.length > 8000000) throw new Error("Wallet response too large.");
    return parse(text);
  } catch {
    throw new Error("The testnet wallet could not be checked. No deposit records were changed.");
  }
}