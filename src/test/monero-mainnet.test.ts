import { describe, expect, it } from "vitest";
import { mainnetPayoutAmounts, normalizeMainnetSnapshot, recipientAfterOutputFee, remainingMainnetFeeReserve, sourceDebit, validMainnetAddress, validateMainnetFeeQuote, validateMainnetIdentity } from "@/lib/monero-mainnet";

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

  it("collects three buyer-paid transfer reserves in addition to the order", () => {
    expect(validateMainnetFeeQuote({ network: "mainnet", per_transfer_atomic: "1000", order_reserve_atomic: "3000", transfer_count: 3 })).toEqual({ per_transfer_atomic: "1000", order_reserve_atomic: "3000", transfer_count: 3 });
    expect(recipientAfterOutputFee("5003000", "1000", true)).toBe("5002000");
  });

  it("subtracts funding, escrow, refund and payout fees from the buyer reserve only", () => {
    const afterFunding = remainingMainnetFeeReserve("3000", ["1000"]);
    const afterEscrow = remainingMainnetFeeReserve("3000", ["1000", "900"]);
    expect(afterFunding).toBe("2000");
    expect(afterEscrow).toBe("1100");
    expect(recipientAfterOutputFee("5001100", "800", true)).toBe("5000300");
    expect(mainnetPayoutAmounts("5000000", afterEscrow, "700")).toEqual({ vendor_atomic: "5000000", buyer_reserve_return_atomic: "400", buyer_fee_atomic: "700" });
  });

  it("never reduces the vendor principal or returns a negative reserve", () => {
    expect(mainnetPayoutAmounts("5000000", "1100", "700").vendor_atomic).toBe("5000000");
    expect(() => mainnetPayoutAmounts("5000000", "700", "700")).toThrow("reserve");
    expect(() => remainingMainnetFeeReserve("1000", ["1001"])).toThrow("exceed");
  });
});
