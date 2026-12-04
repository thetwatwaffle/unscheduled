# TRS Hub — Read-only security & resilience assessment and hardening plan

Nothing was changed. Evidence: repository reads, the stored security scan (last deep scan 2026-12-01, marked out of date), the dependency scan and the database schema listing.

## 1. Architecture (verified)
- TanStack Start app on Lovable hosting; custom domains trshub.info / www. Backend: Lovable Cloud (Postgres + Auth + Storage), one instance for preview and published.
- Browser talks to the database directly with the publishable key; RLS is the main boundary. Privileged work runs in server functions (`src/lib/*.functions.ts`) using the service-role client (`src/integrations/supabase/client.server.ts`), used in ~16 server modules.
- External self-managed systems: Matrix/Synapse (chat.trshub.info), Monero testnet wallet bridge (`scripts/trs_monero_testnet_bridge.py`) on DigitalOcean behind Caddy; mainnet bridge prepared but disabled.
- Public server endpoints: `/api/public/site-access` (session status), `/api/public/jobs/cleanup-market-images`, `/api/public/jobs/process-mainnet-orders` (both gated by `authenticateCronRequest`).

## 2. Verified controls
- Public signup disabled; staff-provisioned accounts; roles only in `user_roles` via `has_role` (no role on profiles).
- Login goes through a server boundary with rate-limit table `account_login_limits`, panic password, lockdown secrets, 6-hour session max age, `member_session_active()` restrictive policies on member tables.
- Service-only tables (no policies, all denied to browser): `chat_accounts`, `chat_moderation_service`, `member_privacy_pins`, `account_restrictions`, `account_ip_bans`, `site_lockdown`, `market_images`, `member_sessions`.
- Money/order state changes only via RPCs (`place_*`, `cancel_market_order`, `finalize_*`, disputes); orders/ledgers deny direct INSERT/UPDATE/DELETE.
- PGP chat: browser-only OpenPGP, ciphertext-only storage, immutable public keys, passphrase-encrypted backups owner-only.
- IP trust limited to validated Cloudflare headers; private market bucket with signed URLs.
- Cron endpoints verify caller before work; `site-access` returns only the caller's own status.

## 3. Findings
| # | Severity | Finding | Where |
|---|---|---|---|
| F1 | High | `ws` memory-exhaustion DoS via `@lovable.dev/ai-gateway` dependency | bun.lock |
| F2 | High (impact) | Matrix passwords and restriction tokens stored as plain text in the database; a service-role or backup leak gives chat-account takeover | `chat_accounts.matrix_password`, `restriction_access_token`, `chat_moderation_service.access_token` |
| F3 | Medium | Two storage policies don't tie files to the uploader (scanner warn) | storage policies on private buckets |
| F4 | Medium | `member_profiles`, `product_reviews`, `chat_rooms`, `vendors` readable by every signed-in member; acceptable only if intended. `vendors.contacts`/`payment_methods` are visible to all members | RLS policies |
| F5 | Medium | Deep security scan is stale (last 2026-12-01; PGP, device-safety, lockdown added since) | scanner |
| F6 | Medium | Existing Matrix sessions not revoked by panic lock (known) | `src/lib/moderation.functions.ts` |
| F7 | Medium | No MFA for admins/owners; admin power rests on one password + 6-hour session | Auth config |
| F8 | Low | `/api/public/site-access` is unauthenticated and calls the auth service per request; abuse could drive load (no platform rate-limit primitive) | `src/routes/api/public/site-access.ts` |
| F9 | Low | Rate limiting exists only for login and Monero requests; feedback, applications, chat writes rely on triggers/idempotency | various |
| F10 | Info | Known logic gaps from codebase notes: cart quantity race, listing-size replacement, partial bridge snapshot treated as orphaned | see project notes |

## 4. What an internet attacker can reach (unauthenticated)
Public pages, `/apply` submission server function, login server function, password-reset flow, `/api/public/site-access`, two cron endpoints (secret-gated), Matrix server login endpoint, Caddy-fronted wallet bridge (token-gated), auth API with the publishable key (RLS denies anonymous reads). A stolen member session reaches all member-readable tables in F4.

## 5. Must be configured outside code
- Lovable Cloud / Auth: leaked-password protection, MFA availability, password policy, JWT expiry, email confirmation — confirm in Cloud auth settings.
- Backups: Cloud keeps ~14 daily snapshots, no point-in-time recovery, storage files excluded.
- DNS/Cloudflare: proxy on, DNSSEC, CAA records, WAF rules and rate limits for `/api/public/*`, login and chat.trshub.info, Bot Fight mode, TLS "Full (strict)", HSTS.
- DigitalOcean: firewall to only Cloudflare/Caddy ports, SSH key-only, disk encryption/snapshots, wallet RPC bound to localhost.
- Synapse: registration/federation off (stated), admin API not public, key-backup enabled.

## 6. Staged plan
Stage 0 — confirm unknowns (manual, see §8).
Stage 1 (quick, low risk): update `ws` (F1); rerun full security scan; fix storage owner policies (F3); review F4 policies and narrow vendor contact fields if not meant for all.
Stage 2 (admin protection): enable TOTP MFA for owner/admin/officer accounts and require it in admin server functions; shorter admin sessions; alert owner on admin role changes.
Stage 3 (secrets at rest): move Matrix credentials to encrypted-at-rest storage (Vault-backed key or re-derivable per-user secret from a server secret via standard HMAC, not custom crypto); rotate all Matrix passwords and service tokens; rotate cron, bridge and lockdown secrets on a schedule.
Stage 4 (abuse): Cloudflare rate-limit rules on login, apply, site-access, chat; extend DB counters to feedback/applications if needed.
Stage 5 (backups): monthly full Cloud export downloaded and stored encrypted (age/GPG with standard tooling) on two off-provider locations, one offline; separate storage-bucket download; Synapse DB + media and signing keys backed up from DigitalOcean; wallet seed offline on paper/metal, never in backups. Retention: 12 monthly + 4 weekly. Quarterly restore test into a separate project, verifying sign-in, orders and PGP decryption.
Stage 6 (monitoring): weekly review of security alerts, auth logs and dependency scan; uptime monitor for site, chat and bridge.

## 7. Encryption notes
TLS everywhere (Cloudflare strict + HSTS); database and storage encrypted at rest by the provider; application secrets in project secrets, never in code. Encryption limits exposure of stolen data; it does not prevent intrusion. No custom cryptography.

## 8. High-risk unknowns needing manual confirmation
1. Auth settings: MFA, leaked-password check, password minimum.
2. Cloudflare: proxy/WAF/TLS mode actually on for trshub.info and chat.trshub.info.
3. DigitalOcean firewall and that wallet RPC/bridge are not directly exposed.
4. Synapse admin API exposure and backup state.
5. Whether any off-provider backup exists today; newest snapshot time in Database → Backups.
6. Who holds wallet seeds and the Android `.jks` key, and where.
7. Whether member-wide reads in F4 are intended.
