import { isLosslessNumber } from "lossless-json";

export const MAINNET_CONFIRMATIONS = 10;
export const MAINNET_NETWORK = "mainnet";
export type MainnetFeePolicy = "buyer" | "vendor" | "split";
export const MAINNET_ORDER_TRANSFER_COUNT = 3;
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
  max_fee_atomic: string;
  subtract_fee_from_output: boolean;
  reserve_return: { address: string; amount_atomic: string } | null;
  txid: string;
  state: "prepared" | "relayed";
};

export type MainnetTransferStatus = MainnetTransfer & {
  transfer?: {
    txid: string; confirmations: number; unlock_time: string; chain_height: number;
    unlocked: boolean; pending: boolean; failed: boolean;
  };
};

export function validateMainnetFeeQuote(raw: unknown) {
  const data = object(raw);
  if (data["network"] !== MAINNET_NETWORK) throw new Error("Mainnet fee quote network mismatch.");
  const perTransfer = BigInt(atomicMainnetInteger(data["per_transfer_atomic"]));
  const reserve = BigInt(atomicMainnetInteger(data["order_reserve_atomic"]));
  if (perTransfer <= 0n || reserve !== perTransfer * BigInt(MAINNET_ORDER_TRANSFER_COUNT) || data["transfer_count"] !== MAINNET_ORDER_TRANSFER_COUNT) throw new Error("Invalid mainnet fee reserve quote.");
  return { per_transfer_atomic: perTransfer.toString(), order_reserve_atomic: reserve.toString(), transfer_count: MAINNET_ORDER_TRANSFER_COUNT };
}

export function validateMainnetServiceAddress(raw: unknown, wallet: "market" | "escrow") {
  const data = object(raw);
  if (data["network"] !== MAINNET_NETWORK || data["wallet"] !== wallet || !validMainnetAddress(data["address"], false)) throw new Error("Invalid mainnet service wallet.");
  return { network: MAINNET_NETWORK, wallet, address: data["address"] as string };
}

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
  const fee = BigInt(atomicMainnetInteger(data["fee_atomic"]));
  const maxFee = BigInt(atomicMainnetInteger(data["max_fee_atomic"]));
  if (fee <= 0n || maxFee <= 0n || fee > maxFee) throw new Error("Prepared fee exceeds the reserve cap.");
  if (typeof data["subtract_fee_from_output"] !== "boolean") throw new Error("Missing fee deduction rule.");
  const rawReserve = data["reserve_return"];
  const reserveReturn = rawReserve === null ? null : object(rawReserve);
  if (reserveReturn && (!validMainnetAddress(reserveReturn["address"]) || BigInt(atomicMainnetInteger(reserveReturn["amount_atomic"])) <= fee)) throw new Error("Invalid buyer reserve return.");
  if (destination["kind"] === "address" && !validMainnetAddress(destination["address"])) throw new Error("Invalid mainnet destination.");
  return {
    network: "mainnet", operation_id: operationId, source: source as MainnetTransfer["source"],
    destination: destination as MainnetTransfer["destination"], amount_atomic: atomicMainnetInteger(data["amount_atomic"]),
    fee_atomic: fee.toString(), max_fee_atomic: maxFee.toString(), subtract_fee_from_output: data["subtract_fee_from_output"],
    reserve_return: reserveReturn ? { address: reserveReturn["address"] as string, amount_atomic: atomicMainnetInteger(reserveReturn["amount_atomic"]) } : null,
    txid, state: state as MainnetTransfer["state"],
  };
}

export function validateMainnetTransferStatus(raw: unknown): MainnetTransferStatus {
  const transfer = validateMainnetTransfer(raw);
  const rawStatus = object(raw)["transfer"];
  if (rawStatus === undefined) return transfer;
  const status = object(rawStatus);
  if (status["txid"] !== transfer.txid || typeof status["pending"] !== "boolean" || typeof status["failed"] !== "boolean" || typeof status["unlocked"] !== "boolean") throw new Error("Invalid mainnet transfer status.");
  const confirmations = safeInteger(status["confirmations"]);
  if (confirmations < 0 || status["pending"] === true && confirmations !== 0) throw new Error("Invalid mainnet confirmations.");
  return { ...transfer, transfer: {
    txid: transfer.txid, confirmations, unlock_time: atomicMainnetInteger(status["unlock_time"] ?? 0),
    chain_height: safeInteger(status["chain_height"]), unlocked: status["unlocked"], pending: status["pending"], failed: status["failed"],
  } };
}

export function remainingMainnetFeeReserve(reserveAtomic: string, feeAtomics: string[]): string {
  const remaining = feeAtomics.reduce((sum, fee) => sum - BigInt(atomicMainnetInteger(fee)), BigInt(atomicMainnetInteger(reserveAtomic)));
  if (remaining < 0n) throw new Error("Network fees exceed the buyer reserve.");
  return remaining.toString();
}

export function mainnetPayoutAmounts(orderAtomic: string, reserveAtomic: string, feeAtomic: string) {
  const vendor = BigInt(atomicMainnetInteger(orderAtomic));
  const reserve = BigInt(atomicMainnetInteger(reserveAtomic));
  const fee = BigInt(atomicMainnetInteger(feeAtomic));
  if (vendor <= 0n || fee <= 0n || reserve <= fee) throw new Error("The buyer reserve cannot cover the payout fee.");
  return { vendor_atomic: vendor.toString(), buyer_reserve_return_atomic: (reserve - fee).toString(), buyer_fee_atomic: fee.toString() };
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
