import { isLosslessNumber } from "lossless-json";

export const TESTNET_CONFIRMATIONS = 10;
export const TESTNET_NETWORK = "testnet";
export const TESTNET_PAYOUTS_ENABLED = false;

export function atomicInteger(value: unknown): string {
  const text = isLosslessNumber(value) ? value.value : typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
  if (!/^[0-9]{1,30}$/.test(text)) throw new Error("Invalid exact integer.");
  return BigInt(text).toString();
}

export function formatTestXmr(value: string): string {
  const amount = BigInt(atomicInteger(value));
  return `${amount / 1000000000000n}.${(amount % 1000000000000n).toString().padStart(12, "0").replace(/0+$/, "") || "0"}`;
}

function safeInteger(value: unknown): number {
  const n = Number(atomicInteger(value));
  if (!Number.isSafeInteger(n)) throw new Error("Invalid height or index.");
  return n;
}

export type TestnetDeposit = { txid: string; amount_atomic: string; confirmations: number; status: "pending" | "confirming" | "confirmed" | "locked" | "failed"; block_height: number; unlock_time: string };

export function validateTestnetIdentity(raw: unknown) {
  if (!raw || typeof raw !== "object") throw new Error("Invalid wallet response.");
  const data = raw as Record<string, unknown>;
  if (data["network"] !== TESTNET_NETWORK) throw new Error("Only Monero testnet is permitted.");
  const address = data["address"];
  const walletAddress = data["wallet_address"];
  // Testnet subaddresses use prefix B; checksum/network validation also happens in wallet RPC.
  if (typeof address !== "string" || !/^B[1-9A-HJ-NP-Za-km-z]{94}$/.test(address)) throw new Error("Invalid testnet subaddress.");
  if (typeof walletAddress !== "string" || !/^[9A][1-9A-HJ-NP-Za-km-z]{94}$/.test(walletAddress)) throw new Error("Invalid testnet wallet.");
  const index = safeInteger(data["address_index"]);
  if (index < 1) throw new Error("A dedicated subaddress is required.");
  return { address, wallet_address: walletAddress, address_index: index };
}

export function normalizeTestnetSnapshot(raw: unknown, expected: { wallet_address: string; address_index: number }, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!raw || typeof raw !== "object") throw new Error("Invalid wallet snapshot.");
  const data = raw as Record<string, unknown>;
  if (data["network"] !== TESTNET_NETWORK || data["wallet_address"] !== expected.wallet_address) throw new Error("Testnet wallet mismatch.");
  const height = safeInteger(data["chain_height"]);
  const walletHeight = safeInteger(data["wallet_height"]);
  if (height < 1 || walletHeight < height) throw new Error("The testnet wallet is still syncing.");
  const transfers = data["transfers"];
  if (!transfers || typeof transfers !== "object") throw new Error("Incomplete transfer snapshot.");
  const buckets = transfers as Record<string, unknown>;
  const deposits = new Map<string, TestnetDeposit>();
  for (const kind of ["pool", "in", "failed"] as const) {
    const rows = buckets[kind] ?? [];
    if (!Array.isArray(rows) || rows.length > 10000) throw new Error("Invalid transfers.");
    for (const rawRow of rows) {
      if (!rawRow || typeof rawRow !== "object") throw new Error("Invalid transfer.");
      const row = rawRow as Record<string, unknown>;
      const subaddr = row["subaddr_index"] as Record<string, unknown> | undefined;
      if (!subaddr || safeInteger(subaddr["major"]) !== 0 || safeInteger(subaddr["minor"]) !== expected.address_index) throw new Error("Transfer belongs to another deposit address.");
      const txid = row["txid"];
      if (typeof txid !== "string" || !/^[a-f0-9]{64}$/.test(txid)) throw new Error("Invalid transaction ID.");
      const blockHeight = kind === "in" ? safeInteger(row["height"]) : 0;
      if (kind === "in" && (blockHeight < 1 || blockHeight >= height)) throw new Error("Invalid deposit block height.");
      const confirmations = blockHeight ? height - blockHeight : 0;
      const unlockTime = atomicInteger(row["unlock_time"] ?? 0);
      const locked = BigInt(unlockTime) >= 500000000n ? BigInt(unlockTime) > BigInt(nowSeconds) : BigInt(unlockTime) > BigInt(height - 1);
      const status = kind === "failed" ? "failed" : kind === "pool" ? "pending" : confirmations < TESTNET_CONFIRMATIONS ? "confirming" : locked ? "locked" : "confirmed";
      const next: TestnetDeposit = { txid, amount_atomic: atomicInteger(row["amount"]), confirmations, status, block_height: blockHeight, unlock_time: unlockTime };
      const previous = deposits.get(txid);
      // Wallet RPC may return multiple receipts for a transaction. Aggregate only
      // identical-state receipts; reject ambiguous snapshots rather than credit twice.
      if (previous) {
        if (previous.status !== next.status || previous.block_height !== next.block_height || previous.unlock_time !== next.unlock_time) throw new Error("Ambiguous transfer snapshot.");
        next.amount_atomic = atomicInteger((BigInt(previous.amount_atomic) + BigInt(next.amount_atomic)).toString());
      }
      deposits.set(txid, next);
    }
  }
  return { height, deposits: [...deposits.values()] };
}