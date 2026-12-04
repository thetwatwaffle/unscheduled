# Retire Matrix from TRS Hub (plan only)

Owner decision: discard unused Matrix chat history; no archive. PGP messaging stays untouched.

## 1. Inventory (verified by code search this turn)

Matrix-only website code
- Route: `src/routes/_authenticated/messages.tsx` (Private messages, matrix-js-sdk client)
- Server functions: `src/lib/chat-matrix.functions.ts` (getChatSession, resolveChatIdentity, ensureChatAccount; reads MATRIX_REGISTRATION_SECRET)
- Server helper: `src/lib/chat-ban.server.ts` (revokeMemberPrivateChat / deactivatePrivateChat)
- Libs: `src/lib/chat-e2ee.ts`, `src/lib/chat-registration.ts`, `src/lib/chat-key-export.ts`, `src/lib/private-chat-queries.ts`
- Component: `src/components/chat-key-export.tsx`
- Tests: `src/test/chat-registration.test.ts`, `src/test/chat-key-export.test.ts`, `src/test/chat-ban.test.ts`
- Dependencies: `matrix-js-sdk`, `@matrix-org/matrix-sdk-crypto-wasm` (package.json)
- Build: `vite.config.ts` plugin "matrix-browser-event-emitter"
- Docs: AGENTS.md rules (Matrix backups, Synapse server, device IDs); roadmap history lines (keep as history)

Callers outside Matrix code (must be edited, not deleted)
- `src/lib/moderation.functions.ts:44` and `src/lib/account-ban.server.ts:10` import revokeMemberPrivateChat — remove the call; bans must keep working.
- Links to `/messages`: `vault.tsx:110` ("Private Chat"), `support.tsx:102` ("Open private Admin chat" with `?member=`), `account-frame.tsx:50`, `member-mobile-navigation.tsx:12,29`. Repoint to `/pgp-messages`.
- `src/lib/membership-tiers.ts:41` maps both `/messages` and `/pgp-messages` to feature "messages" — keep the feature key and the `/pgp-messages` mapping.

Database (Matrix-only)
- Tables: `chat_accounts` (matrix_user_id, matrix_password, restriction_access_token), `private_chats` (room ids), `chat_moderation_service` (access token)
- Origin migrations: 0020, 0021, 0031, 0032, 0033 (leave files in history; retire via new migrations)

Secrets
- `MATRIX_REGISTRATION_SECRET` — Matrix-only.
- `CHAT_SERVER_ROOT_PASSWORD` — ambiguous: likely the DigitalOcean server login. Do not delete until owner confirms nothing else (e.g. backups, other services) runs on that server.

External
- DNS: `chat.trshub.info` record (Cloudflare)
- DigitalOcean server ($12/month): Synapse, its Postgres/SQLite DB, media store, homeserver.yaml, signing key, Caddy site for chat.trshub.info
- Monero testnet bridge runs separately (MONERO_TESTNET_BRIDGE_URL); confirm it is not on the same server before destroying it.

Do NOT remove (shared / not Matrix)
- Community chat: `src/routes/_authenticated/chat.tsx`, `src/lib/chat.functions.ts`, tables `chat_rooms`, `chat_messages`, `chat_categories`, `chat_room_access`, `ring_chat_rooms`, migrations 0019/0022/0035 — website-database chat, not Matrix.
- All PGP: `/pgp-messages`, `src/lib/pgp-*.ts`, `src/components/pgp-settings.tsx`, `pgp_public_keys`, `pgp_key_backups`, `pgp_messages`, `register_pgp_keys`, `openpgp` dependency.
- Feature key "messages" and its tier/overrides rows.

PGP copy to update
- `src/routes/_authenticated/pgp-messages.tsx:86` "Separate from Matrix · End-to-end encrypted · Signed messages" → "End-to-end encrypted · Signed messages". Vault label "PGP Chat" may become "Private messages".

## 2. Staged order

Stage A — Website code removal (reversible by git restore) · Checkpoint 1: owner approves
1. Replace `/messages` route with a redirect to `/pgp-messages` (keeps old bookmarks; carries `member` search param if PGP page supports picking a recipient, else drops it).
2. Repoint nav/vault/support links; update PGP copy.
3. Remove Matrix call from both ban paths; keep all other ban steps.
4. Delete Matrix libs, component, tests, vite plugin; remove both npm packages.
5. Update AGENTS.md: replace Matrix rules with "Private messaging is PGP-only; Matrix retired".
Test gate: typecheck/build OK, full vitest suite passes, ban/IP-ban tests pass, browser check: Vault, mobile nav, Support admin link open PGP messages; `/messages` redirects; PGP send/decrypt still works with two test members.
Rollback point: git restore the commit; publish previous version.

Stage B — Publish (owner publishes) · Checkpoint 2
Live site no longer talks to Matrix. Synapse still running, so rollback is still simple.

Stage C — Final verification before destruction (read-only) · Checkpoint 3
- Count rows in `chat_accounts`, `private_chats`, `chat_moderation_service`; confirm owners are members (not staff test accounts needing notice).
- On the server: count Synapse rooms/events/media size; confirm owner accepts discard.
- Confirm no other service on the DigitalOcean server; confirm ownership of CHAT_SERVER_ROOT_PASSWORD.

Stage D — Database retirement (IRREVERSIBLE except via 14-day snapshot restore) · Checkpoint 4: explicit yes
- Migration 1: revoke grants, drop policies; delete rows from the three tables; mark tables DEPRECATED.
- Optional later Migration 2: drop tables (breaking, needs separate approval).
Test gate: build OK, app works, security scan no new findings.

Stage E — Secrets · Checkpoint 5
- Delete MATRIX_REGISTRATION_SECRET. CHAT_SERVER_ROOT_PASSWORD only after Stage F if server destroyed.

Stage F — External decommission (owner performs; IRREVERSIBLE) · Checkpoint 6
1. Stop Synapse and Caddy site; wait 7 days for complaints (rollback: start again).
2. Destroy server/volumes and its snapshots (discards chat DB, media, signing key — per owner choice, no archive).
3. Remove `chat.trshub.info` DNS record and any Cloudflare rules for it.
4. Cancel DigitalOcean billing for that server.

## 3. Rollback summary
- A/B: fully reversible (git, republish).
- C: read-only.
- D: only by restoring a whole-database snapshot within ~14 days (rolls back everything else too).
- F: none once the server is destroyed.

## 4. Blockers / owner confirmations
1. Approval to start Stage A.
2. Whether Support's "Open private Admin chat" should open PGP with the admin preselected (needs PGP recipient param if absent).
3. What CHAT_SERVER_ROOT_PASSWORD is for and what else runs on the DigitalOcean server.
4. Final go for Stage D and Stage F after counts.
