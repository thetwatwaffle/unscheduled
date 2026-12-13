# Server-enforced device unlock

## Confirmed finding

The current `PrivacyLock` trusts the browser's `trs-privacy-unlocked` value. The live `verify_privacy_pin` function checks the code but returns only a result; it does not establish server-side unlock authority. The live `member_session_active` function checks account and location eligibility, not a verified device unlock. The live order policies require that active session, so bypassing the screen still permits otherwise-authorized order reads.

This is a broad access-control fix, not a safe one-line screen change. Leave the finding active until the direct-access bypass is tested and closed.

## Proposed outcome

Members with an unlock code must verify it before their signed-in session can read private member data or perform protected actions. Changing browser storage or removing the unlock screen must not grant that authority. Members without a configured code retain their existing access rules.

Preserve the existing screen, code lengths, emergency PIN behavior, five-wrong-code account lock, six-hour sign-in limit, account restrictions, location-check requirement, role permissions and site-lockdown exemption. Do not publish automatically.

## Implementation order

1. Inventory all private table policies, storage operations, callable database functions and server handlers, including privileged handlers that use a service client. Identify the minimal control operations that must work while device-locked: status, code verification, sign-out and emergency account lock.
2. Add private server-owned unlock grants bound to the verified user and Auth session identifier. Browser roles must not be able to create or extend grants directly. Successful code verification creates a bounded grant; wrong or emergency codes do not. Code changes/removal invalidate affected grants safely, while a successful save keeps the current device usable.
3. Separate account/session eligibility from device-unlock eligibility to avoid circular checks. Verification and recovery must still require an otherwise-valid session, even though ordinary private access additionally requires an unlock grant. Treat a device lock separately from account revocation so normal unlock does not force a new login.
4. Enforce device-unlock eligibility at private data and action boundaries, including direct order reads, messaging, protected storage and privileged server actions. Keep role and ownership checks; an unlock grants no new permissions. Review exceptions individually rather than allowing all authenticated requests.
5. Replace the browser-storage unlock authority with server status. Hide protected content while status is unknown or locked. On normal idle/background locking, revoke the current session's unlock grant, cancel private requests and clear private cached data and in-memory decrypted messages. A reload must consult server status rather than trust a local flag.
6. Coordinate deployment because preview and the published app share Lovable Cloud. Stage additive changes first; do not enable mandatory enforcement until compatible client/control paths are ready and the owner approves activation. Explain any unavoidable effect on existing signed-in devices before activation.

## Timing and security limits

Preserve the normal five-minute idle and one-minute background screen behavior. A hostile browser can suppress lifecycle events, so those events alone cannot be a server security boundary. Use server-clock expiry with a bounded verified-unlock lifetime; agree the maximum lifetime with the owner before activation, explaining any additional code prompts. Never renew unlock authority merely because a browser claims to be unlocked.

Already-displayed information, downloaded copies and previously issued signed file links cannot be recalled. Clear local private state on normal locking, but do not promise erasure from a hostile device. A still-valid unlocked session remains usable during its allowed window.

## Verification

- Database integration tests: locked sessions cannot read their otherwise-authorized orders or member data, invoke private actions, or mint protected storage links; altered browser storage grants nothing.
- Test valid/wrong/emergency codes, five wrong attempts, expired grants, distinct Auth sessions, code save/removal and members without codes.
- Preserve existing account-restriction, lockdown, Admin exemption and fresh login-location checks; verify recovery operations do not become unrestricted access paths.
- Browser tests: reopen, idle/background lock, successful unlock, immediate lock after saving codes, removal and failure states. Confirm no private page flashes before server status resolves.
- Run the full suite, typecheck and production build. Recheck this security finding; mark it fixed only once enforcement is exercised successfully.

## Approval

Approve this broader access-control work before implementation. No app code, live data or security policy has been changed for this finding yet.
