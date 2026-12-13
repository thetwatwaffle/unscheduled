# Device unlock: staged verification and activation

## Status

The original bypass is confirmed. The fix is staged, not globally activated or published. Keep `lov_finding_c124c5c861dfbe3d` active until compatible screens are published, enforcement is activated with owner approval, and the activated paths are rechecked.

`device_unlock_settings.enforcement_enabled` is false and the disposable pilot selection has been removed. Browser roles cannot read or write this settings table or `member_device_unlocks`. Preview and published clients share this database.

## Enforcement

- A successful PIN verification or save establishes a private grant for the verified user and Auth `session_id`, expiring in 30 minutes using the database clock. Activity and status polling cannot renew it.
- The eligibility check preserves account restrictions, emergency locks, six-hour sessions, location passes, the existing Admin lockdown exemption and OAuth-client exclusions. Device locking is separate from account revocation.
- `member_session_active`, restrictive private-table/storage policies and caller-scoped gates before privileged account/moderation/shipping work enforce unlock authority when enabled. Public application/invite/login endpoints and minimal recovery/status operations stay separate.
- The client never trusts `trs-privacy-unlocked`. Reopen/reload revokes the prior session grant before member loaders; `/unlock` has no private data loader. Idle/background locking hides content, clears private query data and unmounts the in-memory PGP session. Background member tools now mount only inside the privacy gate.

## Checked

- 54 test files, 434 tests passed; platform typecheck and production build passed.
- Real disposable-member tests: populated private orders/profiles/PGP backups and an existing private file, grant forgery/settings tampering denial, protected order-action refusal, correct/wrong/emergency PINs, five wrong attempts, muted sessions, separate real Auth sessions, expiry, code changes/removal and no-code member access.
- Browser at 1280x1800: forged browser flag plus reload refused; wrong code refused; correct code opened Account; reload required a new unlock; five-minute idle hid settings and revoked authority; no page errors. Screenshot was inspected at `/tmp/browser/device-unlock/locked-desktop.png`.
- Basic security checks returned no issues; those checks do not resolve the staged code-level finding.
- Disposable fixtures and pilot selection removed. The temporary Auth account is managed by the test-session tool.

## Activation prerequisites

1. Owner approves publishing compatible screens, separately from activation. Do not activate while old published clients lack the unlock-status/recovery flow.
2. Warn that members with codes will need to enter them again and at most every 30 minutes during continuous use. Earlier five-minute idle and one-minute background locks still apply. A shared Auth session can cover multiple tabs; locking it affects those tabs.
3. Enable global enforcement through the private settings record only after publication is verified. Recheck direct private access and recovery under the published client before marking the finding fixed.

## Limits

A hostile browser can suppress lifecycle events, so the absolute 30-minute grant lifetime remains the authoritative bound. An offline browser hides immediately but cannot revoke server authority until connected; existing authority still expires. Already-downloaded information, decrypted copies and previously issued signed file URLs cannot be recalled. Auth-provider account-management operations remain subject to their own existing Auth checks; the device gate controls app-owned private data and actions.

Physical Safari and Android lifecycle behavior were not tested this turn.
