/**
 * Whether the website's XMR escrow (test and real) is offered to vendors and customers.
 * Off by the owner's choice (26 Dec 2026): checkout is manual payment only and member pages do not mention escrow.
 * The escrow code, tables and admin tools stay in place so it can be switched back on here.
 */
export const XMR_ESCROW_OFFERED: boolean = false;

export const ESCROW_UNAVAILABLE_MESSAGE = "Website XMR checkout is not available. Please use a manual payment method.";

/** Server-side refusal for the functions that start an escrow order. */
export function assertEscrowOffered(): void {
  if (!XMR_ESCROW_OFFERED) throw new Error(ESCROW_UNAVAILABLE_MESSAGE);
}

/** What the buyer agrees to before sending a manual-payment order. */
export function manualPaymentAcknowledgement(): string {
  return XMR_ESCROW_OFFERED
    ? "I understand this manual-payment order has no escrow. An admin can help settle a dispute but cannot hold, return or refund any money, and the vendor and I accept sole responsibility for the payment and for complying with applicable federal and state laws."
    : "I understand I pay the vendor directly and TRS never holds this payment. An admin can help settle a dispute but cannot hold, return or refund any money, and the vendor and I accept sole responsibility for the payment and for complying with applicable federal and state laws.";
}
