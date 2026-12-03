# TRS Market orders and test-XMR lifecycle

## What you will get

- A members-only **Orders** page with **Pending**, **Accepted**, **Escrow**, **Completed**, and **Cancelled/Rejected** sections.
- Each order row shows its unique identifier, vendor, submission date/time, USD total, and exact test-XMR total. **View order** opens a private detail page containing every purchased product, option, quantity, price, shipping charge, status, deadline, and allowed action.
- Buyers see their own orders; vendors see orders for their store; admins and moderators see only the shipping-verification work they are authorized to handle.

## Order flow

1. **Submit:** Checkout creates one unique order per vendor. The buyer must have enough confirmed test XMR; otherwise the order is rejected without changing the cart or balance. A successful order moves the exact amount from available test-XMR balance into a market hold.
2. **Pending:** The vendor can accept or reject for 48 hours. An expired acceptance window automatically cancels the order.
3. **Accepted:** The order moves to Accepted. The vendor has 72 hours to submit shipment evidence privately to admins/moderators. An overdue order is clearly flagged for review rather than silently completed.
4. **Escrow:** Admin/moderator approval records who verified the evidence and when, moves the held test-XMR accounting entry from market hold to escrow hold, and starts the five-day finalization countdown.
5. **Extension:** The buyer can extend twice per order, adding 10 days each time. The first becomes available after 72 hours in escrow; the second becomes available 72 hours after the first. This allows a maximum of 25 days before automatic finalization.
6. **Completed:** The buyer can finalize after receiving the package; otherwise the order finalizes at the deadline. Completion credits the vendor’s test-XMR ledger balance and moves the order to Completed.
7. **Cancellation:** Rejected and expired orders return the full held test-XMR amount to the buyer’s available balance, with no vendor payout. Every balance change has a reason and an auditable event record.

The existing rule permanently erasing the buyer’s real name and shipping address after 10 days remains intact; products, totals, status history, and non-personal transaction evidence remain.

## Safety and access rules

- This extends the **testnet-only prototype**. It does not send real XMR, enable withdrawals, expose wallet keys, or add mainnet support. “Market,” “escrow,” and “vendor wallet” are explicitly labeled test-XMR accounting balances, not claims of an on-chain transfer.
- Only server-side database operations can change status, deadlines, shipping review, or balances. Browser buttons cannot grant themselves permission.
- Repeating a click or retrying a request cannot debit, refund, extend, or pay an order twice.
- Shipping evidence stays private to the order’s vendor and authorized admins/moderators.
- Manual checkout remains unchanged or is replaced only according to your answer to the open checkout question.

## Technical work

- Add order status/deadline fields, exact atomic test-XMR amounts and quoted rate, shipping-review records, and an append-only order/balance event ledger.
- Add guarded database functions for placing, accepting/rejecting, submitting/approving evidence, extending, finalizing, cancelling, and processing expired deadlines.
- Run deadline processing hourly and when orders are read or acted on, so countdowns do not depend on a buyer leaving a page open.
- Build `/orders` and `/orders/$orderId`, expand the vendor Orders page, add an admin/moderator shipping-review queue, and add buyer Orders navigation on desktop and Android layouts.
- Preserve existing orders as historical manual-payment records without inventing test-XMR balances for them.

## Verification

- Test each concrete rule: insufficient balance, exact debit, 48-hour cancellation, vendor-only acceptance, 72-hour shipping deadline, admin/moderator-only approval, extension timing, five-day finalization, manual completion, and duplicate-action prevention.
- Exercise buyer, vendor, moderator, and unauthorized-member paths with disposable accounts.
- Verify the complete flow and order read-back on desktop and phone-sized screens, including that no real-wallet transfer method is called.
