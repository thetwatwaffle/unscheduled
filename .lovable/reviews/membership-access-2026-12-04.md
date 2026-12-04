# Membership access checks

## Findings
- Saved tier assignments work through the actual admin controls, including changing the admin's own membership across all four levels without removing admin access.
- Current live minimums: Marketplace, Group Chat, Private Messages require Disciple; Member Directory, Orders and Testnet Deposits require Exalted. These owner-configured settings were not changed.
- Protected-page guards used `ensureQueryData`, which can return stale cached permissions even after another session upgrades or downgrades the member. Guards now fetch current permissions before protected data loaders.
- Visible membership queries now refresh every ten seconds and whenever the window gains focus. Staff-role operational access no longer waits for a separate membership query in the page gate.
- A complete-site lockout was not reproduced in the preview. Vault, account settings, membership and support are not tier-restricted.

## Verification
- Two disposable signed-in accounts, one temporary admin and one ordinary member, accepted the agreement through the UI.
- Admin saved Disciple, Privileged, Honored and Exalted assignments; each saved value read back through the member row.
- Ordinary member retained Vault, Account, Membership and Marketplace access at every level.
- Exalted opened Orders and Member Directory. Lower levels displayed the configured restriction instead of a loading failure.
- Navigation immediately applied an upgrade or downgrade from the other account; an already-open Orders page restricted itself within the refresh interval after a downgrade. Vault recovery remained usable.
- Admin could open Vault, Market, Members, Orders, Escrow and membership administration after changing their own tier to Disciple.
- No browser runtime errors observed. 251 automated tests passed; preview build OK.
- Temporary tier assignments, elevated permission and agreement acceptances removed; existing member assignments and minimums untouched. No wallet actions or funds changed.

## Limits
Checks used the running preview, not the owner's account or installed Android application. Publish the code changes to apply them to the live website. No payment, Discord role sync or real-XMR activation was added.