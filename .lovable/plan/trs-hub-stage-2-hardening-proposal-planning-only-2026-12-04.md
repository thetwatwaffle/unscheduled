# TRS Hub — Stage 2 hardening proposal (planning only)

Nothing is changed by this plan. Each item needs owner approval before build.

## Verified this turn
- `supabase_vault` 0.3.2 and `pgcrypto` 1.3 are installed (extension list).
- Agent queries into the vault schema are blocked ("Agent access to secrets is not allowed"), so whether app server code (service role) can call vault functions in this Lovable Cloud project is UNVERIFIED.
- Matrix credentials are read/written only in `src/lib/chat-matrix.functions.ts` (ensureChatAccount, lines ~45–72) and `src/lib/chat-ban.server.ts` (~47–50); table `chat_accounts` (matrix_password, restriction_access_token) and `chat_moderation_service.access_token`.
- 0 MFA factors enrolled; no AAL checks in code. Staff/admin server functions live across ~19 files in `src/lib/*.functions.ts`.
- Vendor contacts/payment methods are rendered on the store page `src/routes/_authenticated/market.$vendorId.tsx`, edited in `vendor.tsx`, loaded via `src/lib/market-queries.ts`.

## A. Matrix credentials into Vault — Impact: High · Blocker: provider confirmation
Model: Vault encrypts secret values at rest with a key managed by the platform, outside the database. It protects dumps, exports and backups; it is not end-to-end encryption and does not protect against anyone holding the service role.
Supported API only: `vault.create_secret(secret, name, description)`, `vault.update_secret(id, secret, ...)`, reads via the `vault.decrypted_secrets` view.

Step 0 (blocker): owner/Lovable confirms service-role access to these is supported on Lovable Cloud. If not, alternative: rotate Matrix passwords to a value derived server-side (HMAC-SHA256 of user id with a new project secret) so nothing per-user is stored; uses standard primitives only.
Migration 1 (additive): add nullable `chat_accounts.password_secret_id uuid`, `restriction_secret_id uuid`, `chat_moderation_service.token_secret_id uuid`. Add security-definer functions in `public`, executable only by service_role: `chat_credential_put(user_id, kind, value)` and `chat_credential_get(user_id, kind)` wrapping vault calls; revoke from public/anon/authenticated.
Code: new `src/lib/chat-credentials.server.ts` — read vault first, fall back to plaintext column; writes go to both during transition. Update the two callers.
Backfill: one-off server job copies each row into vault, then checks get() equals column.
Migration 2 (after a week of verified reads): null out plaintext columns, mark them DEPRECATED (no drop).
Rotation: per member, set new Matrix password via Synapse admin API, then vault.update_secret; moderation token reissued the same way.
Rollback: before Migration 2, revert code (fallback column still populated). After it, restore = re-derive by rotating passwords (vault still holds values).
Tests: unit tests for fallback order, dual-write, missing secret error; integration: chat login after backfill; ban flow still deactivates Matrix.

## B. MFA for owner/admin/moderator/staff — Impact: High · Owner action: enroll devices
- Enable TOTP factor in auth settings (owner/provider setting).
- Add an "Authenticator" section on `/account` (enroll, verify, list factors) using `supabase.auth.mfa.enroll/challenge/verify/listFactors`; sign-in page prompts for code when `getAuthenticatorAssuranceLevel()` returns nextLevel aal2.
- Enforcement in server: shared helper `requireElevatedAal` in `src/lib/staff-auth.server.ts` reads the `aal` claim of the verified JWT; elevated-role server functions reject aal1 with a clear message. DB: restrictive policy helper `public.staff_aal_ok()` = not elevated OR `auth.jwt()->>'aal' = 'aal2'`, applied to admin-only tables in a later migration.
- Rollout without lockout: phase 1 optional + banner (2 weeks); phase 2 enforce only for roles whose members all enrolled; grace flag table `mfa_enforcement` (owner-set date).
- Break-glass: two factors per elevated account (phone + backup device); owner accounts (Admin, TRS, TheTwatWaffler) can unenroll another staff member's factors via server function using the admin API, never their own; owner self-recovery = second owner account. Recovery codes are not native; document offline storage of backup TOTP seed.
- Tests: aal1 staff call rejected; aal2 accepted; member unaffected; owner reset works and cannot target self; panic/lockdown flows unchanged.
- Rollback: turn enforcement flag off; factors remain harmless.

## C. Vendor contact visibility — Impact: Low · Recommend: defer
Contacts are part of the store page every buyer uses to pay off-site. Narrowing to "buyers with an order" breaks pre-order contact. Option if wanted later: move contacts into a separate table readable via an RPC that requires market access + active session + logs reads. Defer until owner confirms buyers don't need contact before ordering.

## D. Rate limiting — Impact: Medium · Mostly owner/provider action
Platform has no built-in rate-limit primitive; prefer Cloudflare (owner configures):
- `/api/public/site-access`: 60 req/min/IP.
- Login and password-reset server-function paths (`/_serverFn/*` POST from `/auth`, `/forgot-password`): 10/min/IP, challenge after.
- `/apply` submission: 5/hour/IP.
- chat.trshub.info `/_matrix/client/*/login`: 10/min/IP.
Code-side (approval needed): reuse the existing `account_login_limits` pattern for application submissions and feedback (DB counter per IP/user, 5/hour). Tests: 6th submit rejected, window resets.

## Blockers / owner actions
1. Confirm Vault is supported for app server code on Lovable Cloud (A Step 0).
2. Turn on authenticator-app factor in auth settings; choose enforcement date (B).
3. Confirm whether buyers need vendor contacts before ordering (C).
4. Configure Cloudflare rate-limit rules (D).
5. Deep security scan still pending from the Security tab.
