import { describe, expect, it } from "vitest";
import { parse } from "lossless-json";
import { atomicInteger, formatTestXmr, normalizeTestnetSnapshot, validateTestnetIdentity, TESTNET_PAYOUTS_ENABLED } from "@/lib/monero-testnet";

const wallet = "9" + "a".repeat(94);
const address = "B" + "a".repeat(94);
const txid = "f".repeat(64);
const expected = { wallet_address: wallet, address_index: 1 };
function snapshot(height = 110, extra: Record<string, unknown> = {}) {
  return { network: "testnet", wallet_address: wallet, chain_height: height, wallet_height: height, transfers: { in: [{ txid, amount: "1000000000000", height: 100, subaddr_index: { major: 0, minor: 1 }, unlock_time: 0, ...extra }] } };
}

describe("Monero testnet deposit safety", () => {
  it("accepts a dedicated testnet subaddress", () => {
    expect(validateTestnetIdentity({ network: "testnet", address, wallet_address: wallet, address_index: 1 }).address_index).toBe(1);
  });
  it("rejects mainnet and stagenet allocations", () => {
    for (const network of ["mainnet", "stagenet"]) expect(() => validateTestnetIdentity({ network, address, wallet_address: wallet, address_index: 1 })).toThrow();
  });
  it("rejects a primary address as a per-account deposit address", () => {
    expect(() => validateTestnetIdentity({ network: "testnet", address: wallet, wallet_address: wallet, address_index: 0 })).toThrow();
  });
  it("preserves atomic amounts above the JavaScript safe integer limit", () => {
    const parsed = parse('{"amount":9007199254740993}') as Record<string, unknown>;
    expect(atomicInteger(parsed["amount"])).toBe("9007199254740993");
    expect(formatTestXmr("9007199254740993")).toBe("9007.199254740993");
  });
  it("rejects rounded floating-point amounts", () => {
    expect(() => atomicInteger(9007199254740992)).toThrow();
    expect(() => atomicInteger(1.5)).toThrow();
  });
  it("requires ten confirmations", () => {
    expect(normalizeTestnetSnapshot(snapshot(109), expected).deposits[0]?.status).toBe("confirming");
    expect(normalizeTestnetSnapshot(snapshot(110), expected).deposits[0]?.status).toBe("confirmed");
    expect(normalizeTestnetSnapshot(snapshot(110), expected).deposits[0]?.confirmations).toBe(10);
  });
  it("keeps time-locked confirmed receipts locked", () => {
    expect(normalizeTestnetSnapshot(snapshot(110, { unlock_time: "2000000000" }), expected, 1900000000).deposits[0]?.status).toBe("locked");
  });
  it("keeps block-locked receipts locked", () => {
    expect(normalizeTestnetSnapshot(snapshot(110, { unlock_time: "120" }), expected).deposits[0]?.status).toBe("locked");
  });
  it("tracks mempool receipts with zero confirmations", () => {
    const raw = { network: "testnet", wallet_address: wallet, chain_height: 110, wallet_height: 110, transfers: { pool: [{ txid, amount: "1000000000000", subaddr_index: { major: 0, minor: 1 } }] } };
    expect(normalizeTestnetSnapshot(raw, expected).deposits[0]).toMatchObject({ confirmations: 0, status: "pending" });
  });
  it("refuses receipts for another account", () => {
    expect(() => normalizeTestnetSnapshot(snapshot(110, { subaddr_index: { major: 0, minor: 2 } }), expected)).toThrow();
  });
  it("refuses a changed wallet", () => {
    expect(() => normalizeTestnetSnapshot({ ...snapshot(), wallet_address: "9" + "b".repeat(94) }, expected)).toThrow();
  });
  it("refuses unsynced or incomplete snapshots", () => {
    expect(() => normalizeTestnetSnapshot({ ...snapshot(), wallet_height: 109 }, expected)).toThrow();
    expect(() => normalizeTestnetSnapshot({ network: "testnet", wallet_address: wallet, chain_height: 110, wallet_height: 110 }, expected)).toThrow();
  });
  it("reduces confirmations when the chain height rolls back", () => {
    expect(normalizeTestnetSnapshot(snapshot(105), expected).deposits[0]?.confirmations).toBe(5);
  });
  it("never enables payouts", () => {
    expect(TESTNET_PAYOUTS_ENABLED).toBe(false);
  });
});