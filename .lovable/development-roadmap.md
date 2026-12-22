# TRS Development Roadmap

Status as of 2026-12-04 (HEAD `eeb6f79`). Evidence-based: status labels describe the repository and checks recorded in this project, not the published site unless stated. Supersedes nothing — `roadmap.md` stays the running task log; this document is the prioritized plan.

## Status labels
- **VERIFIED** — built and exercised (tests and/or signed-in browser/database checks recorded).
- **PARTIAL** — some parts built or verified; named gaps remain.
- **CODE-BUILT** — implemented and tested in code, but disconnected, disabled or unexercised in real operation.
- **UNVERIFIED** — may exist/work, but no evidence gathered here (often provider or external settings).
- **BLOCKED (owner)** — waits on an owner decision or external action.
- **NOT BUILT**.

"Published/live" is never assumed: the preview and published app can differ until the owner publishes.

---

## A. Vision and pillars
TRS is a secure, private community for harm reduction, sobriety, personal accountability and mutual support, with an integrated private marketplace.

1. **Security & Privacy** — highest priority. Every feature is judged first by what it exposes.
2. **Marketplace & Commerce** — equal top priority. Private vendor stores, orders, and (eventually) escrow.
3. **Essential platform** — membership, PGP private messaging, community (group) chat and selected social features are first-class requirements, not end-of-build extras.

Fixed constraints:
- PGP (`/pgp-messages`) is the only private-message stack. Matrix private chat is retired from website code and must not return without owner approval. Community chat stays a separate moderated group chat.
- PGP as built has **no forward secrecy** (static long-term keys). Never claim otherwise.
- Real XMR stays disabled until dedicated mainnet infrastructure exists and small-amount launch checks pass. No real funds have moved.
- Escrow carries legal/operational risk; fees and paid benefits are undecided. Payments and escrow are never activated silently.

---

## B. Current-state inventory

### B1. PGP messaging and key lifecycle — PARTIAL (functionally VERIFIED, crypto review pending)
- Browser-only OpenPGP (`openpgp` ^6.3.3); keys generated in `src/lib/pgp-crypto.ts` as ECC `curve25519Legacy`, passphrase-protected (library-default S2K/cipher choices). Migrations `0064`–`0067`.
- VERIFIED (`.lovable/reviews/pgp-chat-2026-12-04.md`): two-member signed+encrypted delivery, site-data clearing and recovery from the owner-only encrypted backup, wrong-passphrase rejection, forged-sender denial, immutable public keys, ciphertext-only storage, restrictive active-session policies.
- VERIFIED: in-memory unlocked session across navigation, manual/5-min idle/hidden/sign-out clearing (7 tests, commit `93ab3ce`); distinct unlock errors (`35d548a`); TRS and Admin key pairs fingerprint-matched.
- CODE-BUILT, not exercised in a browser: show-passphrase toggle, private passphrase hint (`pgp-hint.ts`), logged `admin_reset_pgp_keys` (commit `c0dde0b`). Owner reported the flow "worked perfectly" for unlock; the reset itself has not been run.
- Known limits (from the read-only audit this session): no forward secrecy; browser trusts the server-served key directory (no fingerprint verification UX/key pinning); encrypted backups are offline-crackable if the database leaks, so passphrase strength matters; trust in web-delivered code; no key rotation; no attachments; reset deletes both parties' ciphertext.

### B2. TLS / infrastructure security — PARTIAL / UNVERIFIED
- Domains `trshub.info`, `www.trshub.info` point at Lovable; `notify.trshub.info` verified for email. Primary-domain redirect setting: BLOCKED (owner click, Project Settings → Domains).
- Cloudflare connecting-IP enforcement verified locally; deployed header UNVERIFIED.
- Cloudflare WAF/rate-limit rules: NOT BUILT (external). App-level rate limits limited to the login boundary.
- DigitalOcean: Monero testnet bridge (`scripts/trs_monero_testnet_bridge.py`) behind Caddy/HTTPS verified working. Matrix/Synapse at `chat.trshub.info` still running externally — decommission Stages B–F BLOCKED (owner approval).
- `ws` vulnerability patched (`73f513c`). Deep security scan stale since 2026-12-01 (owner can rerun from the Security tab).

### B3. Auth, MFA, sessions, backups — PARTIAL
- VERIFIED: staff-created accounts only, public signup off, username login via rate-limited server boundary, current-password password changes, 3-change username limit, role hierarchy in `user_roles`.
- CODE-BUILT, logic-tested only: device safety net (6-hour sessions, unlock/panic PINs, privacy lock, sign-out everywhere, site lockdown via `SITE_LOCKDOWN_*`), panic "help" password (`341c56a`, `d037b12`). Not yet exercised in a signed-in browser.
- VERIFIED: 180-day sign-in IP history with owner/officer/self visibility (advisory flags only).
- MFA: NOT BUILT. 0 factors enrolled, no AAL checks (proposal exists in Stage 2 plan).
- Leaked-password protection, provider password/JWT settings: UNVERIFIED.
- Matrix credentials still stored in service-only tables in plaintext; Vault extension installed, runtime use unverified. Becomes moot after Matrix data retirement (Stage D).
- Backups: provider daily snapshots exist (same-project restore, storage excluded); latest snapshot, independent exports, storage-bucket copies, wallet seeds and Android `.jks` offline copies all UNVERIFIED. No restore test performed.

### B4. Marketplace / vendor / order lifecycle — PARTIAL (testnet VERIFIED)
- VERIFIED: vendors, stores, listings with sizes, reviews, per-vendor cart and shipping, USD-cent pricing with display-only coins, categories, search/filters, featured 2×2 slots, vendor applications with metadata stripping, private signed-URL images with cleanup, manual (Cash App/crypto TXID) orders with buyer acknowledgement, 10-day PII erasure, cancellation RPC.
- VERIFIED (testnet, `.lovable/reviews/order-cycle-2026-12-03.md`): 11 isolated orders through accept/reject, shipping review, finalize, extensions, disputes, refunds, cancellations.
- Known open issues from that review: CoinGecko throttling (HTTP 429) on quotes, moderator loses view of a cancelled order, overdue shipping mislabeled; autonomous scheduler not verified end-to-end.
- Codebase hazards: listing size edits can empty carts (gotcha #2); cart cap duplicated browser/DB (#7); rating/price calculated three ways (#5).
- Vendor contact/payment fields member-readable by design; narrowing deferred (checkout needs them).

### B5. Monero: testnet vs real XMR
- Testnet: VERIFIED operational (remote/own testnet node, wallet RPC, bridge, subaddresses, a 0.01 test-XMR deposit). More test-XMR needed for further escrow tests (BLOCKED, owner faucet/mining).
- Mainnet: CODE-BUILT and DISCONNECTED — `src/lib/monero-mainnet*.ts`, `mainnet-order-settlement.server.ts`, buyer-paid fee reserve, 10 confirmations, idempotent journal, scheduled job route. 213 website + bridge tests passed on rolled-back data. **No real funds moved; checkout disabled.**
- BLOCKED (owner): dedicated mainnet server with synced local node, wallet seed custody, small-amount launch checks, legal review of escrow, fee decision.
- Bridge snapshot completeness hazard (gotcha #1) must be resolved before mainnet.

### B6. Membership and access control — VERIFIED (payments NOT BUILT)
- Four tiers (Disciple/Privileged/Honored/Exalted, $0/$5/$15/$25 display), admin area/channel minimums, per-member overrides, live-refreshing access (`.lovable/reviews/membership-access-2026-12-04.md`), editable benefits page, founding reward (launch date unset).
- Versioned member agreement gate (`2026-12-03`) — legal review recommended, not done.
- Required 7-day feedback — VERIFIED.
- Paid tiers, benefits, payment processing: BLOCKED (owner decisions); no charges exist.

### B7. Community chat and social — VERIFIED / PARTIAL
- Category > channel > thread group chat, admin-only structure writes, tier-gated channels — VERIFIED earlier; not re-verified since Matrix removal (code untouched by it).
- Profiles, private friend lists, presence, member directory, staff-verified Discord links — VERIFIED.
- Moderation (mute/ban/IP-ban with role hierarchy) — VERIFIED; Matrix-related gotchas #3/#4 are obsolete after Stage A and should be cleaned from notes.
- Mute duration copy duplicated (gotcha #6, small fix pending).

### B8. Android / F-Droid — PARTIAL (owner-operated)
- PWA manifest and icons in repo; mobile UI verified at 384×681.
- APK built externally by owner (package `com.trs_marketplace.app`; F-Droid list live with 1.00.4/10004; 1.0.09/10009 checked, same signing key, link handed to owner 22 Dec 2026). F-Droid repo publication, signing-key backup and device testing: BLOCKED (owner).

### B9. Notifications, domain, email
- Managed email from `notify.trshub.info`: domain verified, test send accepted; inbox delivery UNVERIFIED.
- Discord: announcements-only bot VERIFIED; 1.0.0.7 notes prepared, posting BLOCKED (owner review/send). No user/role sync by rule.

### B10. Governance, legal, payments
- Public terms and policies pages live in code; must not disclose portal systems. Internal portal documentation NOT BUILT (only when requested).
- Undecided (BLOCKED, owner): paid benefits, escrow fee 1–3%, new-vendor fee, launch date, legal review of agreement and escrow. Vendor premium prices recorded ($100/$85 featured, $50 Priority Support via owner's YouMail numbers) — billing NOT BUILT.

---

## C. Prioritized workstreams

Order: S = Security & Privacy, M = Marketplace, P = Platform essentials. S and M are co-equal; P runs alongside, never parked.

| # | Workstream | Pillar | Depends on | Done when (acceptance) |
|---|---|---|---|---|
| 1 | PGP cryptographic review (read-only) and immediate hardening that keeps PGP | S/P | — | Written review of key params, S2K, cipher prefs, signature binding, key directory trust; fixes chosen by owner; each fix tested; no forward-secrecy claim |
| 2 | Key verification UX (fingerprint display + "verified" marking, warn on change) | S/P | 1 | Members can compare fingerprints; unexpected key change is visible; tested with two accounts |
| 3 | Admin/staff MFA (TOTP + AAL2 on privileged actions, recovery path) | S | owner approval | All admins enrolled; privileged server functions reject AAL1; recovery tested without lockout |
| 4 | Backups and restore drill | S | owner actions | Export + storage + wallet/.jks offline copies confirmed; one restore test documented |
| 5 | Browser-verify device safety net, panic password, PGP reset, hint | S | — | Each exercised with disposable accounts, results recorded |
| 6 | Matrix retirement Stages B–F | S | owner approval per stage | Published, counts confirmed, tables/secrets removed, Synapse/DNS decommissioned; PGP + community chat unaffected |
| 7 | Rate limiting / WAF | S | owner Cloudflare access | Rules documented and tested against public endpoints |
| 8 | Market correctness fixes (cart-safe size edits, shared rating/price summary, atomic cart quantity, quote fallback, moderator cancelled-order view, overdue label) | M | owner OK on large fixes | Regression tests per issue; signed-in check of store/search/reviews |
| 9 | Full testnet escrow re-run incl. scheduler | M | more test-XMR | Autonomous deadlines verified on published app; report updated |
| 10 | Bridge snapshot completeness | M/S | — | Missing vs empty bucket tests; site rejects incomplete snapshots |
| 11 | Mainnet readiness gate | M | 3, 4, 9, 10, owner server, legal, fee decision | Dedicated synced node; seed custody plan; small-amount live checks pass; owner explicitly activates |
| 12 | Community chat re-verification + mute copy fix | P | — | Signed-in group chat check after Matrix removal; mute wording derived from one constant |
| 13 | Membership payments and benefits | M/P | owner decisions, legal | Only after decisions; never silently enabled |
| 14 | Android/F-Droid release pipeline | P | owner | Signed build continuity, F-Droid repo, device test |

Nothing is "done" without: passing tests that cover it, a clean build, a signed-in check for user-facing behaviour, and — for anything claimed live — verification on the published site.

---

## D. Backlog categories

### Required (platform cannot launch without)
- Membership access, agreement gate, feedback — keep verified with each change.
- PGP private messaging (workstreams 1, 2, 5) — first-class.
- Community chat and profiles/social (12).
- Market correctness (8) and testnet lifecycle (9).
- Email delivery confirmation; primary domain setting.

### Security
- PGP review/hardening (1, 2), MFA (3), backups/restore (4), safety-net verification (5), Matrix retirement (6), WAF/rate limits (7), bridge completeness (10), leaked-password setting, fresh deep scan, legal review of agreement.
- Longer term: forward secrecy only via a vetted protocol/library (e.g. Signal-protocol libraries or MLS/OpenMLS), likely in a pinned Android build — no custom cryptography.

### Deferred (end-of-build / post-feature-freeze)
- **Production code obfuscation and reverse-engineering friction** — stays deferred; see `.lovable/potential-security-ideas.md`. Not moved forward.
- Paid tiers/benefits billing, vendor premium billing, escrow fees (until owner decisions).
- Passkey/biometric sign-in (waits on provider support). Discord sign-in (not supported; server-members-only if ever).
- Internal portal documentation (on request).

---

## E. Blockers and owner actions
- Approve each Matrix retirement stage B–F; then decommission Synapse/DNS on DigitalOcean.
- Approve MFA rollout; check auth settings (leaked-password protection, password minimum).
- Rerun deep security scan from the Security tab.
- Confirm backups: latest snapshot, take a database export, download storage buckets, store wallet seeds and Android `.jks` offline.
- Obtain more testnet XMR (faucet or own mining) for escrow re-tests.
- Provision dedicated mainnet server + synced node; decide seed custody.
- Decide paid benefits, escrow fee, new-vendor fee, launch date; obtain legal review of agreement and escrow.
- Set primary domain; confirm a notification email reached the inbox.
- Review/send Discord 1.0.0.7 notes; publish when ready (preview ≠ published).
- F-Droid repo publication and device testing.

---

## F. Recommended immediate next task
**Read-only PGP cryptographic review (workstream 1)**, producing a short report of concrete, PGP-preserving fixes for owner approval. Basis: PGP is now the sole private-message stack and functionally verified, but its key choices rely on library defaults (`curve25519Legacy`, default S2K), the key directory is trusted blindly, and backups are offline-crackable — these are the highest-impact open privacy questions that need no external access. In parallel the owner can unblock security items that only they can do: rerun the deep scan and confirm backups (E).
