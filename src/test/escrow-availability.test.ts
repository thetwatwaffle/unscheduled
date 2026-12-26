import { describe, expect, it } from "vitest";
import { assertEscrowOffered, manualPaymentAcknowledgement, XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";

describe("manual payment is the only way to pay", () => {
  it("does not offer XMR escrow to vendors and customers", () => {
    expect(XMR_ESCROW_OFFERED).toBe(false);
  });

  it("refuses to start an escrow order", () => {
    expect(() => assertEscrowOffered()).toThrow("Website XMR checkout is not available.");
  });

  it("asks the buyer to accept the terms without mentioning escrow", () => {
    expect(manualPaymentAcknowledgement()).not.toMatch(/escrow|xmr/i);
    expect(manualPaymentAcknowledgement()).toContain("cannot hold, return or refund any money");
  });
});
