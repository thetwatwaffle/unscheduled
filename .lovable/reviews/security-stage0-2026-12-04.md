# Security Stage 0 verification — 2026-12-04

Read-only except one dependency lockfile update (ws). No migrations, policy, auth, secret, hosting, wallet or data changes.

## Scans
- Database scan rerun 18:13 UTC: 11 findings (6 warn, 5 info), all access-rule/storage style; no critical.
- Deep scan: last 2026-12-01, out of date (not rerun; needs owner request).
- Dependency scan: before — ws 8.21.1 high (DoS, via @lovable.dev/ai-gateway, also @tanstack/devtools-event-bus, jsdom); after — clean.

## Findings
| # | Sev | Status | Evidence | Exploitability |
|---|---|---|---|---|
| D1 | High→fixed | ws 8.21.1 → 8.23.1 (all declaring ranges are ^8.x, compatible). 273/273 tests pass | bun.lock | Needed an open WebSocket to app server; low reach in practice |
| M1 | High impact | Confirmed: Matrix passwords + restriction tokens stored as plain text | chat_accounts (service-only), src/lib/chat-matrix.functions.ts:45-72, src/lib/chat-ban.server.ts:47 | Not browser-readable (no policies). Exposed only via service key, DB export or backup leak |
| S1 | Low (likely false positive) | Flagged "market" and "member-profiles" rules are RESTRICTIVE session gates (`bucket <> X OR member_session_active()`), not grants. Actual write/delete rules are folder-owner bound; reads limited to own folder or referenced images | storage.objects policies | Members can view images referenced by profiles/listings — intended |
| S2 | Info | "Vendors update own images" has no WITH CHECK; Postgres reuses USING, so owner folder still enforced | storage.objects | None found |
| V1 | Low | vendors.contacts/payment_methods readable by any member with market access + active session (needed for checkout) | policies on vendors | A compromised member session can list all vendor contacts |
| R1 | Medium | member_profiles, product_reviews, chat_rooms readable by all signed-in members — consistent with community design | pg policies | Requires member session |

## Managed secret storage
Project secrets (server env) exist and are used. A database vault extension was not found referenced in code; whether supabase_vault is enabled must be confirmed before Stage 3. No custom crypto proposed.

## Backups (verified vs unverified)
- Lovable Cloud: ~14 daily DB snapshots, same-project restore only, no point-in-time recovery, storage files excluded (provider fact). Newest snapshot time: UNVERIFIED — check More → Database → Manage → Backups.
- Independent restorable copy: Database export (More → Database → Manage → Settings) — none known to exist. UNVERIFIED.
- Storage buckets (market, member-profiles, vendor-applications, order-shipping): not in snapshots; need separate download.
- Synapse DB, media, homeserver.yaml, signing key: on DigitalOcean, not covered by Lovable. UNVERIFIED.
- Wallet seeds / wallet files / Android .jks: must be offline, never in app backups. UNVERIFIED.

## Prioritized changes needing approval
1. Rerun deep security scan (no runtime effect).
2. Enable auth leaked-password check; decide admin MFA (auth policy change).
3. Encrypt Matrix credentials at rest via managed vault after confirming availability; then rotate Matrix passwords/service token.
4. Cloudflare rate-limit/WAF rules (outside code).
5. Monthly export + storage + Synapse off-provider encrypted backups; quarterly restore test.
6. Optional: narrow vendor contact reads to buyers at checkout.

## Stage 1 verification (18:15 UTC)
- Last commit 73f513c touched only bun.lock (one line: ws 8.21.1→8.23.1) and this report. Working tree clean.
- Tests: vitest exit 0 (273 passed). Production build: exit 0.
- Deep scan: no deep-scan tool available this session; last deep scan 2026-12-01 remains stale. Owner action: run it from the Security tab.
- Vault: supabase_vault 0.3.2 and pgcrypto 1.3 installed — managed option exists for Matrix credentials (Stage 3, needs approval).
- MFA: 0 enrolled factors; app code has no MFA/AAL checks. Provider supports TOTP; not configured.
- Leaked-password check / password minimum / JWT expiry: not readable from repo (config.toml holds only project id). UNVERIFIED — owner checks More → Users → Auth settings.
- Session: app-enforced 6h max (src/lib/device-safety.ts) + DB member_session_active; provider JWT/refresh settings unverified.
- Buckets: market, member-profiles, vendor-applications, order-shipping — all private, size limits 1–8 MB, MIME allowlists set.
- Backups: no tool reads snapshot inventory; owner verifies in Database → Backups.
