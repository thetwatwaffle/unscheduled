import { describe, expect, it } from "vitest";
import { normalizeMainnetSnapshot, recipientAfterOutputFee, sourceDebit, validMainnetAddress, validateMainnetIdentity } from "@/lib/monero-mainnet";

const wallet = "4" + "A".repeat(94);
const address = "8" + "B".repeat(94);
const txid = "a".repeat(64);
const base = {
  network: "mainnet", wallet_address: wallet, chain_height: 101, wallet_height: 101,
  transfers: { in: [], pool: [], failed: [], out: [], pending: [] },
};

describe("mainnet wallet identity", () => {
  it("accepts only a mainnet primary wallet and dedicated subaddress", () => {
    expect(validateMainnetIdentity({ network: "mainnet", wallet_address: wallet, address, address_index: 1 })).toEqual({ wallet_address: wallet, address, address_index: 1 });
    expect(validMainnetAddress(wallet)).toBe(true);
    expect(validMainnetAddress(address, true)).toBe(true);
    expect(() => validateMainnetIdentity({ network: "testnet", wallet_address: wallet, address, address_index: 1 })).toThrow("mainnet");
  });
});

describe("mainnet deposit reconciliation", () => {
  it("rejects omitted transfer buckets instead of treating them as empty", () => {
    const partial = { ...base, transfers: { in: [], pool: [], failed: [] } };
    expect(() => normalizeMainnetSnapshot(partial, { wallet_address: wallet, address_index: 1 })).toThrow("Incomplete");
  });

  it("accepts explicit empty outgoing buckets and credits ten-confirmation unlocked deposits", () => {
    const result = normalizeMainnetSnapshot({ ...base, transfers: { ...base.transfers, in: [{ txid, amount: "5000000000000", height: 90, unlock_time: "0", subaddr_index: { major: 0, minor: 1 } }] } }, { wallet_address: wallet, address_index: 1 });
    expect(result.deposits).toEqual([{ txid, amount_atomic: "5000000000000", confirmations: 11, status: "confirmed", block_height: 90, unlock_time: "0" }]);
  });

  it("keeps recent or locked deposits unavailable", () => {
    const recent = normalizeMainnetSnapshot({ ...base, transfers: { ...base.transfers, in: [{ txid, amount: "1", height: 100, unlock_time: "0", subaddr_index: { major: 0, minor: 1 } }] } }, { wallet_address: wallet, address_index: 1 });
    const locked = normalizeMainnetSnapshot({ ...base, transfers: { ...base.transfers, in: [{ txid, amount: "1", height: 90, unlock_time: "200", subaddr_index: { major: 0, minor: 1 } }] } }, { wallet_address: wallet, address_index: 1 });
    expect(recent.deposits[0]?.status).toBe("confirming");
    expect(locked.deposits[0]?.status).toBe("locked");
  });
});

describe("exact network-fee accounting", () => {
  it("keeps recipient principal intact when the source pays the fee additionally", () => {
    expect(recipientAfterOutputFee("5000000000000", "12345", false)).toBe("5000000000000");
    expect(sourceDebit("5000000000000", "12345", false)).toBe("5000000012345");
  });

  it("deducts output-funded fees without changing the source debit", () => {
    expect(recipientAfterOutputFee("5000000000000", "12345", true)).toBe("4999999987655");
    expect(sourceDebit("5000000000000", "12345", true)).toBe("5000000000000");
  });

  it("rejects a fee that consumes the whole output", () => {
    expect(() => recipientAfterOutputFee("100", "100", true)).toThrow("exceeds");
  });
});
