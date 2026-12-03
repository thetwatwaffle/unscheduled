# Test-XMR buyer/vendor verification — December 3, 2026

## Scope and limits
- Three disposable signed-in accounts: buyer, vendor, reviewer (admin, then moderator).
- Eleven isolated orders: nine test-XMR and two manual Cash App orders.
- Real wallet connection and address creation succeeded. No new on-chain deposit was sent: one synthetic confirmed test credit funded the workflow checks and was removed afterwards.
- One test-XMR checkout used a fresh server quote through the UI. Eight branch orders used the existing database order operation and the last successful quote after CoinGecko returned HTTP 429. Both manual orders were submitted through the UI.
- Only temporary order dates were advanced to exercise multi-day waits. Mainnet remained disconnected; no real funds moved.

## Verified
- Empty balance refused checkout without removing the cart.
- Two $3 items plus one $2 vendor shipping charge produced an $8 order, quoted at 36,290 USD cents per XMR: 22,044,640,397 atomic test-XMR.
- Separate vendor session accepted orders, submitted shipping proof, and rejected an order with full refund.
- Admin approved shipping; buyer finalized; vendor credit appeared in its own wallet UI.
- Buyer cancelled pending test-XMR and manual orders; admin cancelled escrow and manual orders. Manual cancellation did not create a ledger refund.
- Moderator approved shipping and cancelled an escrow order; database read-back confirmed cancellation and refund. Moderator could not resolve a dispute.
- First and second extensions added ten days. Early extensions/disputes and a third extension were rejected. Disputes opened 48 hours after either extension; a disputed order remained paused past its finalization date.
- Admin awarded one dispute to each side, with one loss each on the disposable losing accounts.
- Acceptance expiry refunded the buyer; finalization expiry credited the vendor when deadline processing was invoked by normal order actions. Autonomous scheduled execution was not independently verified.
- Admin oversight displayed all nine test-XMR orders. Its current screen excludes manual-payment orders.
- All nine test-XMR orders had exactly one settlement entry: six refunds and three vendor credits. Final buyer balance 933,866,078,809 atomic plus vendor balance 66,133,921,191 atomic equaled the synthetic initial 1,000,000,000,000 atomic.
- 236 website tests and 25 Python wallet-bridge tests passed; latest app compilation reported success. Phone order view had no horizontal overflow.

## Fixed during verification
1. Admin-visible tier rows caused the current-member access query to fail with multiple rows. Tier and individual permission reads now explicitly filter by the signed-in account. Two regression tests cover admin-visible tiers and other members' permission overrides.
2. Test-XMR dispute history incorrectly claimed real-XMR settlement was processing. The shared history entry now says only that the admin resolved the dispute.

## Remaining findings, not changed
- CoinGecko throttling makes repeated checkout quotes unavailable. A controlled fresh-price service/cache or provider fallback needs a separate change; no stale-price bypass was enabled.
- After moderator cancellation, the order stops matching the moderator's active-order read policy, so its UI cannot reliably show the cancelled result. Moderators also lack a general pending/manual order review queue. These need a scoped permission/queue change to support the owner's “cancel any order” requirement fully.
- Overdue shipping is accepted and marked late; no automatic shipping-deadline cancellation occurs. The owner's original instruction required a 72-hour shipping target but did not specify its penalty.
- No new on-chain deposit, autonomous scheduler run, or third-loss permanent ban was exercised here. Mainnet remains unverified and disabled.
- The wallet server retains the newly allocated test subaddress label; no destructive wallet operation was attempted.

## Cleanup
Cleanup read-back confirmed zero test orders, stores, categories, deposits, ledger entries, or elevated reviewer roles. Disposable auth accounts expire at the end of this turn.