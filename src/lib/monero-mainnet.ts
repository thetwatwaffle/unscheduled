import { isLosslessNumber } from "lossless-json";

export const MAINNET_CONFIRMATIONS = 10;
export const MAINNET_NETWORK = "mainnet";
export type MainnetFeePolicy = "buyer" | "vendor" | "split";
export type MainnetTransferState = "preparing" | "prepared" | "relayed" | "confirmed";

export function atomicMainnetInteger(value: unknown): string {
  const text = isLosslessNumber(value) ? value.value : typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
  if (!/^[0-9]{1,30}$/.test(text)) throw new Error("Invalid exact integer.");
  return BigInt(text).toString();
}

export function formatMainnetXmr(value: string): string {
  const amount = BigInt(atomicMainnetInteger(value));
  return `${amount / 1000000000000n}.${(amount % 1000000000000n).toString().padStart(12, "0").replace(/0+$/, "") || "0"}`;
}

function safeInteger(value: unknown): number {
  const n = Number(atomicMainnetInteger(value));
  if (!Number.isSafeInteger(n)) throw new Error("Invalid height or index.");
  return n;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid wallet response.");
  return value as Record<string, unknown>;
}

export function validMainnetAddress(value: unknown, subaddress?: boolean): value is string {
  if (typeof value !== "string") return false;
  const standard = /^4[1-9A-HJ-NP-Za-km-z]{94}$/.test(value);
  const sub = /^8[1-9A-HJ-NP-Za-km-z]{94}$/.test(value);
  return subaddress === true ? sub : subaddress === false ? standard : standard || sub;
}

export function validateMainnetIdentity(raw: unknown) {
  const data = object(raw);
  if (data["network"] !== MAINNET_NETWORK) throw new Error("Only Monero mainnet is permitted.");
  const address = data["address"];
  const walletAddress = data["wallet_address"];
  if (!validMainnetAddress(address, true)) throw new Error("Invalid mainnet subaddress.");
  if (!validMainnetAddress(walletAddress, false)) throw new Error("Invalid mainnet wallet.");
  const index = safeInteger(data["address_index"]);
  if (index < 1) throw new Error("A dedicated subaddress is required.");
  return { address, wallet_address: walletAddress, address_index: index };
}

export type MainnetDeposit = { txid: string; amount_atomic: string; confirmations: number; status: "pending" | "confirming" | "confirmed" | "locked" | "failed"; block_height: number; unlock_time: string };

export function normalizeMainnetSnapshot(raw: unknown, expected: { wallet_address: string; address_index: number }, nowSeconds = Math.floor(Date.now() / 1000)) {
  const data = object(raw);
  if (data["network"] !== MAINNET_NETWORK || data["wallet_address"] !== expected.wallet_address) throw new Error("Mainnet wallet mismatch.");
  const height = safeInteger(data["chain_height"]);
  const walletHeight = safeInteger(data["wallet_height"]);
  if (height < 1 || walletHeight < height) throw new Error("The mainnet wallet is still syncing.");
  const buckets = object(data["transfers"]);
  // Missing buckets are not empty buckets: an incomplete snapshot must never orphan or credit funds.
  for (const key of ["in", "pool", "failed", "out", "pending"]) {
    if (!Array.isArray(buckets[key]) || (buckets[key] as unknown[]).length > 10000) throw new Error("Incomplete transfer snapshot.");
  }
  const deposits = new Map<string, MainnetDeposit>();
  for (const kind of ["pool", "in", "failed"] as const) {
    for (const rawRow of buckets[kind] as unknown[]) {
      const row = object(rawRow);
      const subaddr = object(row["subaddr_index"]);
      if (safeInteger(subaddr["major"]) !== 0 || safeInteger(subaddr["minor"]) !== expected.address_index) throw new Error("Transfer belongs to another deposit address.");
      const txid = row["txid"];
      if (typeof txid !== "string" || !/^[a-f0-9]{64}$/.test(txid)) throw new Error("Invalid transaction ID.");
      const blockHeight = kind === "in" ? safeInteger(row["height"]) : 0;
      if (kind === "in" && (blockHeight < 1 || blockHeight >= height)) throw new Error("Invalid deposit block height.");
      const confirmations = blockHeight ? height - blockHeight : 0;
      const unlockTime = atomicMainnetInteger(row["unlock_time"] ?? 0);
      const locked = BigInt(unlockTime) >= 500000000n ? BigInt(unlockTime) > BigInt(nowSeconds) : BigInt(unlockTime) > BigInt(height - 1);
      const status = kind === "failed" ? "failed" : kind === "pool" ? "pending" : confirmations < MAINNET_CONFIRMATIONS ? "confirming" : locked ? "locked" : "confirmed";
      const next: MainnetDeposit = { txid, amount_atomic: atomicMainnetInteger(row["amount"]), confirmations, status, block_height: blockHeight, unlock_time: unlockTime };
      const previous = deposits.get(txid);
      if (previous) {
        if (previous.status !== next.status || previous.block_height !== next.block_height || previous.unlock_time !== next.unlock_time) throw new Error("Ambiguous transfer snapshot.");
        next.amount_atomic = atomicMainnetInteger((BigInt(previous.amount_atomic) + BigInt(next.amount_atomic)).toString());
      }
      deposits.set(txid, next);
    }
  }
  return { height, deposits: [...deposits.values()] };
}

export type MainnetTransfer = {
  network: "mainnet";
  operation_id: string;
  source: "member" | "market" | "escrow";
  destination: { kind: "member" | "address"; address?: string; user_id?: string };
  amount_atomic: string;
  fee_atomic: string;
  txid: string;
  state: "prepared" | "relayed";
};

export function validateMainnetTransfer(raw: unknown): MainnetTransfer {
  const data = object(raw);
  if (data["network"] !== MAINNET_NETWORK) throw new Error("Mainnet transfer network mismatch.");
  const operationId = data["operation_id"];
  const txid = data["txid"];
  const source = data["source"];
  const state = data["state"];
  if (typeof operationId !== "string" || !/^[0-9a-f-]{36}$/i.test(operationId)) throw new Error("Invalid transfer operation.");
  if (typeof txid !== "string" || !/^[a-f0-9]{64}$/.test(txid)) throw new Error("Invalid transfer transaction.");
  if (!["member", "market", "escrow"].includes(String(source))) throw new Error("Invalid transfer source.");
  if (!["prepared", "relayed"].includes(String(state))) throw new Error("Invalid transfer state.");
  const destination = object(data["destination"]);
  if (!["member", "address"].includes(String(destination["kind"]))) throw new Error("Invalid transfer destination.");
  return {
    network: "mainnet", operation_id: operationId, source: source as MainnetTransfer["source"],
    destination: destination as MainnetTransfer["destination"], amount_atomic: atomicMainnetInteger(data["amount_atomic"]),
    fee_atomic: atomicMainnetInteger(data["fee_atomic"]), txid, state: state as MainnetTransfer["state"],
  };
}

export function recipientAfterOutputFee(amountAtomic: string, feeAtomic: string, subtractFee: boolean): string {
  const amount = BigInt(atomicMainnetInteger(amountAtomic));
  const fee = BigInt(atomicMainnetInteger(feeAtomic));
  if (fee <= 0n || (subtractFee && fee >= amount)) throw new Error("Network fee exceeds the transfer amount.");
  return (subtractFee ? amount - fee : amount).toString();
}

export function sourceDebit(amountAtomic: string, feeAtomic: string, subtractFee: boolean): string {
  const amount = BigInt(atomicMainnetInteger(amountAtomic));
  const fee = BigInt(atomicMainnetInteger(feeAtomic));
  if (fee <= 0n || (subtractFee && fee >= amount)) throw new Error("Network fee exceeds the transfer amount.");
  return (amount + (subtractFee ? 0n : fee)).toString();
}
