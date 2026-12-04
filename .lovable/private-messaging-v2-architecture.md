# TRS Private Messaging 2.0 / Automatic Key Management System (AKMS)

**Status:** planning only; no implementation authorized  
**Audit date:** 2026-12-04  
**Repository audited:** HEAD `0e77328`, clean worktree before this document  
**Published-site caveat:** this audit verifies repository source, not that the published site serves this exact commit. No application code, tests, dependencies, database objects/data, policies, auth, secrets, infrastructure, or deployment were changed.

## 1. Executive summary and target product experience

Private Messaging 2.0 should feel like a polished member messenger, not a PGP utility. A member opens **Messages**, chooses a person, and reads or sends. The application discovers public keys, checks their fingerprints, encrypts and signs outgoing messages, verifies and decrypts incoming messages, and retains old keys for history. Ordinary use should not require members to understand fingerprints, armored keys, OpenPGP packets, or key exchange.

The recommended path is evolutionary:

1. Keep every existing OpenPGP key, encrypted backup, and ciphertext message readable.
2. Add client-side fingerprint verification, versioned public keys, a local public-only contact keyring, explicit changed-key handling, and non-destructive rotation.
3. Keep the existing encrypted-backup-plus-chat-passphrase flow as the guaranteed multi-device recovery mechanism; it already permits historical decryption on a new PC.
4. Add device registration and optional device-to-device enrollment as a convenience, not as the only recovery path.
5. Build the familiar messaging UX around ciphertext metadata and in-memory plaintext.
6. Evaluate a vetted forward-secret protocol only after the PGP migration is stable. Run it alongside a permanently retained legacy PGP reader; never silently downgrade a forward-secret conversation to static PGP.

**Static OpenPGP does not provide forward secrecy.** AKMS improves automation, trust decisions, recovery, and lifecycle management; it does not change that cryptographic fact. If a member's long-term private key is later compromised, recorded messages encrypted to that key can be decrypted. A future Double Ratchet or MLS design can improve forward secrecy and post-compromise security for new conversations, but cannot retroactively protect existing PGP ciphertext.

### Target experience

- First use sets up messaging automatically, with a short, understandable recovery step rather than a cryptography lesson.
- Existing members keep their current keys and passphrase; no forced key regeneration.
- Conversation list shows people, unread counts, timestamps, and last-message previews after unlock; while locked, previews remain protected.
- Desktop uses a conversation list beside the active thread; mobile uses list and thread screens with clear back navigation.
- History syncs as ciphertext independently of whether the device currently has the private key available.
- A new PC can read old conversations after the member supplies the existing chat passphrase or completes an explicitly approved device transfer.
- Key replacement never silently succeeds. Sending pauses only for a real trust anomaly, with a useful explanation and recovery path.
- Manual Lock, five-minute inactivity lock, immediate document-hidden lock, sign-out clearing, refresh/tab-close re-unlock, and the separate portal privacy lock remain in force.
- Community chat remains the separate moderated category/channel/thread product. AKMS does not reintroduce Matrix or silently convert community chat into an E2EE group protocol.

### Non-negotiable invariants

- No plaintext message, unlocked private key, or passphrase in React Query caches, URLs, logs, `localStorage`, `sessionStorage`, IndexedDB, cookies, analytics, crash reports, or server records.
- Only encrypted private-key material may be persisted. Public keys and non-secret device identifiers may be cached.
- The server must never receive an unlocked private key. Device transfer must encrypt it end-to-end to the new device before relay.
- Old-format decryption remains available throughout and after migration.
- No custom cryptographic protocol, homemade ratchet, homemade key exchange, or obfuscation-as-security claim.
- TLS protects transport; it does not solve malicious website code, XSS, a compromised service role, or a compromised unlocked endpoint.
- Destructive deletion, retention changes, and real protocol cutover each need separate owner approval.

---

## 2. Current architecture map

### 2.1 Source and dependency evidence

| Area | Current implementation | Evidence |
|---|---|---|
| OpenPGP dependency | `openpgp` range `^6.3.3`, lockfile resolved to `6.3.3`; dynamically imported in browser and key-registration server function | `package.json:69`; `bun.lock:1132`; `src/lib/pgp-crypto.ts:13,20,34,40`; `src/lib/pgp.functions.ts:11` |
| Key generation | Browser generates `type: "ecc"`, `curve: "curve25519Legacy"`, display-name user ID, armored public and passphrase-encrypted private keys; minimum passphrase length 12 | `src/lib/pgp-crypto.ts:10-15` |
| Effective library defaults | v4 keys (`v6Keys: false`), legacy protection (`aeadProtect: false`), AES-256 preference, SHA-512 preference; Argon2 parameters exist but are not selected by application code | installed `node_modules/openpgp/dist/lightweight/openpgp.mjs:1492-1590`; compatibility note in `node_modules/openpgp/README.md:82` |
| Registration | Authenticated server function checks active member session, parses both keys, requires an encrypted private key and matching fingerprints, requires encryption/signing capability, then calls service-only `register_pgp_keys` | `src/lib/pgp.functions.ts:5-20`; `drizzle/migrations/0064_separate_pgp_messages.sql:36-41` |
| Existing-key immutability | One `pgp_public_keys` row per member; insertion fails if present. Browser has SELECT only; service role has ALL | `0064:1-10,36-41` |
| Unlock | Browser reads armored private backup, compares its fingerprint to the directory value, then decrypts with the separate chat passphrase; errors distinguish unreadable backup, mismatch, and rejected passphrase | `src/lib/pgp-crypto.ts:18-30`; `src/routes/_authenticated/pgp-messages.tsx:63-69` |
| Session memory | `PgpSessionProvider` holds `{userId, key}` in React state/ref inside the authenticated layout; no storage. Navigation preserves it; account change, manual lock, five idle minutes, hidden document, provider unmount, refresh, tab close, and sign-out clear it | `src/components/pgp-session.tsx:12-80`; `src/routes/_authenticated/route.tsx:20-24`; `src/test/pgp-session.test.tsx:39-130` |
| Portal safety | Separate optional portal PIN uses `sessionStorage` only for an unlocked boolean, not key material. Portal idle lock is five minutes and background lock is one minute; PGP's own document-hidden lock is immediate | `src/components/device-safety.tsx:15-58`; `src/lib/device-safety.ts:5-8` |
| Public-key discovery | Browser loads every public key in pages of 500; member and recipient records are found client-side | `src/lib/pgp-queries.ts:4-12`; `src/routes/_authenticated/pgp-messages.tsx:29-41` |
| Encryption | Signed JSON envelope `{id, sender, recipient, text}`; text trimmed, 1–4000 chars. Encrypts to directory copies of sender and recipient public keys | `src/lib/pgp-crypto.ts:4-7,33-37` |
| Decryption | Requires exactly one valid signature from directory sender key, then checks signed ID/sender/recipient against row metadata | `src/lib/pgp-crypto.ts:39-46` |
| Send | Random UUID reused for retry; browser inserts ciphertext directly. Duplicate key error `23505` is treated as idempotent success. Draft/pending plaintext is memory-only | `src/routes/_authenticated/pgp-messages.tsx:70-84` |
| Message loading | Every five seconds, loads all participant messages in pages of 500 ordered by `created_at,id`; active thread decrypts in parallel. Plaintext is local component state only | `src/lib/pgp-queries.ts:18-25`; `src/routes/_authenticated/pgp-messages.tsx:32-61` |
| Backup export | Public key and encrypted private key can be downloaded as armored files | `src/lib/pgp-queries.ts:27-32`; `src/components/pgp-settings.tsx:38-49` |
| Hint | Optional plaintext hint, max 120 chars, owner-readable beside encrypted backup. Creation rejects a hint containing the whole passphrase; later editor and RPC do not repeat that check | `src/lib/pgp-hint.ts`; `src/components/pgp-settings.tsx:22-33,60-69`; `0067:1-9` |
| Admin reset | Admin only, never self; admin target requires owner. Logs actor/target/old fingerprint, then deletes public-key row, cascading backup and both sides' ciphertext | `src/components/pgp-key-reset.tsx`; `0067:11-36`; `AGENTS.md:73` |
| Legacy route | `/messages` redirects to `/pgp-messages`; old `?member=` is dropped | `src/routes/_authenticated/messages.tsx` |
| Profiles/contacts | Member directory and private friend list already exist; profiles expose the stored public key/fingerprint | `src/lib/member-profile-queries.ts`; `src/routes/_authenticated/members.$userId.tsx:8,16`; `PgpPublicKey` in `src/components/pgp-settings.tsx:54-58` |
| Community chat | Separate plaintext moderated rooms, category > channel > thread, paginated 100 messages and content-free realtime invalidation | `src/routes/_authenticated/chat.tsx`; `src/lib/chat-queries.ts:5-83`; `src/lib/chat.functions.ts` |

### 2.2 Current database structures and access

| Table | Important fields | Access and retention |
|---|---|---|
| `pgp_public_keys` | `user_id` PK -> `profiles.id ON DELETE CASCADE`; `public_key`; `fingerprint` 40–64 lowercase hex; `created_at` | Active signed-in members can SELECT. Service role writes. One key per member (`0064:1-10`). |
| `pgp_key_backups` | `user_id` PK -> `pgp_public_keys.user_id ON DELETE CASCADE`; `encrypted_private_key`; `created_at`; later `passphrase_hint` | Owner-only SELECT with active-session policies; service role ALL (`0064:11-19`, `0065`, `0067:1`). |
| `pgp_messages` | `id` UUID PK; `sender_id`; `recipient_id`; `ciphertext`; `created_at`; sender != recipient | Participants SELECT; sender inserts as self; active-session and `messages` feature policies; no authenticated UPDATE/DELETE grant (`0064:21-35`, `0065`, `0066`). |
| `pgp_key_resets` | `id`; `target_user_id`; `actor_id`; `old_fingerprint`; `created_at` | Admin read; reset RPC writes as authenticated caller (`0067:11-36`). |

Both message foreign keys cascade when either participant's public-key row is deleted. Therefore current admin reset and account/key-row deletion can destroy both parties' history. Otherwise messages have indefinite application retention. Database snapshots may retain deleted ciphertext for a provider-dependent period; that was not verified here.

### 2.3 Existing end-to-end flows

**Create:** Account settings -> browser key generation -> authenticated server validation -> service-only RPC -> one public row plus one encrypted backup. The unlocked generated key is not retained as an unlocked messaging session by this flow.

**Unlock:** Messages route loads public directory and own encrypted backup -> member enters chat passphrase -> browser fingerprint check and private-key decryption -> unlocked key enters authenticated-layout memory provider.

**Send:** select a member with a public key -> construct signed v1 envelope -> encrypt to sender and recipient -> direct browser INSERT -> invalidate encrypted-message query.

**Read:** poll participant ciphertext -> select thread -> verify/decrypt using current directory key -> store plaintext in memory -> clear on lock/unmount conditions.

**Recover on another PC:** sign in -> download same encrypted backup -> enter same chat passphrase -> unlock original private key -> fetch historical ciphertext -> decrypt. This requires no old device and is the strongest existing reuse opportunity for AKMS.

### 2.4 Tests and prior-report reconciliation

- `src/test/pgp-crypto.test.ts` has eight tests covering backup recovery, sender self-decryption, wrong passphrase, unreadable/mismatched backup, forged sender, altered metadata, and absence of plaintext in ciphertext.
- `src/test/pgp-session.test.tsx` has seven tests covering navigation persistence, no storage writes, manual plaintext clearing, inactivity/reset behavior, hidden-document lock, sign-out/account change, and refresh/provider destruction.
- `src/test/pgp-hint.test.ts` has two hint checks.
- `.lovable/reviews/pgp-chat-2026-12-04.md` records a successful two-account browser recovery exercise, but its line 11 says keys clear on leaving the page. **Current source supersedes that statement:** `PgpSessionProvider` now intentionally survives route navigation.
- No tests were run for this planning task. Historical test totals in prior reports are not represented as fresh results here.

### 2.5 Reuse opportunities

- Reuse `PgpSessionProvider` and its tested lock semantics as the session boundary for AKMS.
- Reuse `unlockPgpKey`, v1 envelope parsing, encrypt/decrypt functions, and frozen v1 fixtures behind a versioned legacy adapter.
- Reuse `PassphraseInput`, encrypted-key export, server-side registration validation, membership feature gating, and active-session enforcement.
- Reuse member profiles and private friends for people discovery; do not require members to paste public keys.
- Reuse community chat's responsive two-pane presentation, pagination concepts, and content-free update-doorbell pattern, but not its plaintext message storage.
- Keep `PrivacyLock` and PGP session lock independent: passing the portal PIN must not silently unlock the private messaging key.

---

## 3. Target architecture

### 3.1 Logical diagram

```text
Member browser / future bundled Android client
  ├─ Messaging UI (no crypto decisions)
  ├─ Conversation service (metadata, pagination, unread cursors)
  ├─ AKMS orchestrator
  │    ├─ Legacy OpenPGP v1 adapter (permanent read support)
  │    ├─ OpenPGP v2 adapter (versioned keys)
  │    └─ Future vetted protocol adapter (separate release)
  ├─ Contact keyring + trust store (per member, per browser profile)
  │    └─ IndexedDB: public keys/fingerprints/trust metadata only
  ├─ Ciphertext cache/outbox (optional; never plaintext)
  └─ Unlocked key session (memory only; existing provider)

Authenticated TRS backend
  ├─ Public key versions + append-only public key events
  ├─ Owner-only encrypted private-key backups
  ├─ Device public metadata + encrypted transfer envelopes
  ├─ Participant-only ciphertext messages/events
  └─ Read cursors/delivery metadata (only if owner approves metadata)
```

Suggested future module boundaries (names are proposals, not files created now):

- `src/lib/messaging/akms.*`: discovery, verification, lifecycle orchestration.
- `src/lib/messaging/openpgp-v1.*`: current wire format, unchanged.
- `src/lib/messaging/openpgp-v2.*`: versioned envelopes and key references.
- `src/lib/messaging/keyring.*`: public-only local persistence and trust transitions.
- `src/lib/messaging/devices.*`: enrollment and encrypted transfer orchestration.
- `src/lib/messaging/session.*`: integration with the existing memory-only provider.
- `src/components/messaging/*`: presentational components with no key material persistence.

### 3.2 Public key directory

The server directory is a distribution and audit source, not an unquestioned trust root. Each member can have multiple versions:

- `key_version_id`, owner UUID, monotonically increasing version number.
- Armored public key and fingerprint.
- Status: `active`, `retired`, or `revoked`.
- Created/retired/revoked timestamps and optional public reason category.
- Superseded key-version reference.
- Optional protocol identifier for future adapters; PGP rows remain distinct from future ratchet/MLS prekey material.

Only one version may be active for a member/protocol. Old public keys remain readable for signature verification. Retired keys are not selected for new encryption. Revoked keys are not selected for new encryption, but remain available to validate historical signatures with an explicit status indicator.

Every client recomputes the fingerprint from the armored public key. A stored fingerprint column is only a cross-check. Encryption or verification refuses a mismatch even if the database row looks authoritative.

### 3.3 Per-member contact keyring and local cache

Each browser profile maintains a separate keyring namespace for each TRS account. An entry contains only public material and trust metadata:

```text
contact_user_id
key_version_id
armored_public_key
computed_fingerprint
directory_fingerprint
first_seen_at / last_seen_at
status and directory event version
trust: unverified | manually_verified | blocked
previous_fingerprints/version identifiers
last_directory_sync_at
```

Rules:

- Public keys and fingerprints may use IndexedDB. No private key, passphrase, plaintext preview, decrypted search index, or unlocked session may use it.
- Clear account-namespaced caches and plaintext memory on sign-out/account switching; do not leak one member's social graph to the next user of the browser.
- First-seen means first seen by this member/device, not cryptographically verified.
- Manual verification state stays local by default. Synchronizing it as plaintext would reveal trust relationships and decisions. Optional future synchronization must encrypt the private trust store to the member's own devices; this is separate from public-key-only synchronization.
- Public directory/history synchronization is safe to repeat and rebuild. A lost cache is not key loss.
- On unexpected replacement, retain previous entries, mark the change, block new sends to the replacement, and require review. Never silently mark a new key verified.

### 3.4 Own-key backup and device registry

Keep the existing owner-only encrypted backup as the recovery anchor. Add versioned backups so rotation never overwrites the only backup capable of reading old messages.

A device record is operational metadata, not proof that hardware is trustworthy:

- Random device UUID, owner, user-supplied/default label, created/last-seen timestamps.
- Website `session_id` binding where available; `requireSupabaseAuth` already exposes JWT claims, and current database session checks use `auth.jwt()->>'session_id'` (`auth-middleware.ts:93-107`; `0063_session_six_hours.sql`).
- Status and revocation metadata.
- Optional public device-transfer key versions; private transfer keys never leave the device unencrypted.

A revocation record must be checked by the server on message/directory/backup sync. A browser-only disabled button is not revocation. Existing account-wide sign-out and six-hour session enforcement remain independent safeguards.

### 3.5 Message encryption/decryption pipeline

**Send:**

1. Resolve the recipient and active directory version.
2. Recompute fingerprints and reconcile with the member's keyring.
3. If first seen, record `unverified`; if changed unexpectedly, stop before encryption and show the trust review.
4. Validate a versioned envelope in memory. Include schema/protocol version, message/event UUID, conversation participants, sender and recipient key-version IDs, message kind, optional signed client send time, and optional reply target.
5. Derive the sender public key from the unlocked private key for self-encryption; do not depend solely on a server-supplied copy of the sender key.
6. Encrypt and sign with the maintained OpenPGP library. Persist only ciphertext and allowed metadata.
7. Use an idempotency UUID. A retry repeats the same operation; a duplicate acknowledgement does not duplicate the visible message.
8. Clear pending plaintext only after acknowledgement or after converting it to an encrypted outbox item.

**Receive:**

1. Fetch participant-authorized ciphertext with incremental pagination rather than repeatedly loading all history.
2. Select the adapter from authenticated format metadata; unknown future versions fail closed without destroying the row.
3. v1 rows use the exact current envelope and fallback behavior.
4. v2 rows use the indicated own key version and sender historical public key version. Server metadata is cross-checked against the signed envelope, never trusted alone.
5. Require signature verification and participant/ID binding. Distinguish missing key, wrong/retired key, corrupt ciphertext, signature failure, identity mismatch, and changed-key trust block.
6. Put plaintext only in volatile component state. Clear it on every existing lock condition.
7. Retain undecryptable ciphertext for later recovery; never replace it with an error string in storage.

**Replies, edits, deletion, receipts:**

- Replies are signed references inside encrypted envelopes.
- Edits, if approved, are new signed edit events referencing an earlier message by the same sender. Do not mutate old ciphertext. UI must disclose edit history; an edit cannot erase screenshots, exports, or previously compromised plaintext.
- Delete-for-everyone cannot be guaranteed. A signed tombstone may hide content in cooperating TRS clients, but is not secure erasure. Hard deletion also cannot recall recipient exports or database snapshots and needs separate retention approval.
- “Sent” means accepted by the server. “Delivered” requires a device acknowledgement. “Read” requires an explicit signed/encrypted receipt or a server read cursor; both expose additional activity metadata. Never infer read state from decryption alone unless product copy states that limitation.

### 3.6 Message synchronization and history

Ciphertext history sync and cryptographic key availability are separate states:

| State | What the member sees |
|---|---|
| Ciphertext synced, key locked | Conversations, permitted timestamps, unread counts, “Encrypted message” previews |
| Ciphertext synced, key unlocked | Decrypted previews, thread text, in-memory search |
| Ciphertext synced, old private key unavailable | History remains stored but is unreadable; recovery UI, no deletion |
| Offline with encrypted cache | Previously synced ciphertext and public keys; plaintext only if already unlocked in memory |
| Offline without cache/key | Explicit reconnect/unlock state; no fake delivery or empty-history claim |

Conversation previews are decrypted locally from the latest message; the server cannot generate plaintext previews. Search runs over decrypted, loaded messages in memory. A persistent plaintext search index is prohibited. An optional offline outbox stores ciphertext, not drafts in plaintext. Ordinary drafts remain memory-only unless a separately reviewed encrypted-draft design is approved.

### 3.7 Session lifecycle

Retain the current provider and listener model. AKMS may cache encrypted backups and public keys, but an unlocked private key remains memory-only. Refresh and tab close require re-unlock. Manual Lock immediately clears unlocked keys, decrypted previews/thread text, drafts, pending plaintext, and crypto operations through generation/cancellation checks. Five-minute inactivity and document-hidden behavior remain. Device revocation and sign-out also stop future server sync; JavaScript cannot guarantee complete memory wiping.

A future “trusted device stays unlocked after refresh” option would change the current security boundary and is not part of the recommended initial release.

---

## 4. Multi-device design and recovery consequences

### 4.1 Alternatives

| Design | Historical decryption on new PC | Advantages | Costs/risks | Recommendation |
|---|---|---|---|---|
| A. Existing encrypted backup + chat passphrase | Yes, without old device | Already implemented and exercised; simple; server sees only encrypted backup | Offline passphrase guessing if backup leaks; lost passphrase can make history unrecoverable | **Required baseline** |
| B. Device-to-device transfer of identity-key capability | Yes, while an enrolled unlocked device is available | Avoids typing recovery passphrase on new device; explicit approval on old device | Requires online/cooperating old device; relay and approval UX; compromised old device can approve a bad device | **Recommended optional addition** |
| C. Per-device encrypted key envelopes | Yes, after enrollment | Server can relay ciphertext targeted to one device; revoke future envelopes | Needs carefully reviewed standard wrapping; revoked/stolen device may already have copied key | Use to implement B only after design/library review |
| D. Persistent trusted-device unlock | Yes, often without passphrase after refresh | Smoothest ordinary use | Weakens current refresh/tab-close re-unlock rule; browser profile theft becomes more damaging | **Deferred; separate owner approval** |
| E. Hardware/passkey-protected wrapping | Potentially yes on enrolled devices | Strong endpoint binding and recovery possibilities | Platform/browser variability, authenticator loss, managed-auth support is not equivalent to encryption-key support | Future prototype only; no support claim |

### 4.2 Recommended design: A + B/C, preserving current session rules

**Guaranteed new-PC path:**

1. Member signs in on the new PC and passes normal membership/session checks.
2. Server synchronizes public directory, encrypted own-key backup, and ciphertext history. This does not yet make messages readable.
3. Browser recomputes public/backup fingerprints and refuses mismatches.
4. Member enters the existing chat passphrase. Browser decrypts the original private key in memory.
5. Old v1 and migrated v2 messages decrypt locally. No key regeneration occurs.
6. The device is registered for visibility/revocation after successful authentication/unlock; registration is not itself proof of key possession.

**Optional approved-device shortcut:**

1. New device generates an ephemeral device-transfer key pair locally and publishes only its public transfer key with an enrollment request. The private transfer key stays in memory while waiting.
2. Existing unlocked device displays both device labels and a short authenticated comparison code derived using a reviewed standard mechanism; the member explicitly approves.
3. Existing device encrypts the identity private key to the new device's transfer public key using a vetted library/profile. Only this encrypted envelope is relayed by TRS.
4. New device decrypts in memory, verifies the identity fingerprint, and gains access to history for that session.
5. Transfer request is single-use and expires. Subsequent refresh still requires the recovery passphrase or another approved transfer unless trusted-device persistence is separately approved.

Do not invent the comparison-code or wrapping protocol from primitives during implementation. Select a maintained, reviewed library/profile and test it first. If no suitable browser-compatible design passes review, ship passphrase recovery only rather than improvising cryptography.

### 4.3 Required scenarios

**Passphrase lost, at least one unlocked healthy device remains:**

- Allow re-encryption of the same private-key backup with a new passphrase only after explicit member confirmation and appropriate website reauthentication. This does not change the public key/fingerprint and preserves old-message access.
- Optionally enroll a replacement device before locking the last healthy device.
- Do not silently rotate or reset the key.

**Passphrase lost, no unlocked device remains:**

- Existing encrypted backup and historical ciphertext cannot be decrypted by staff. This is an irreversible cryptographic recovery limitation, not a support bug.
- Member may create a new active key for future messages after explicit warning. Retain old public key, encrypted backup, and ciphertext for possible later recovery. Old history remains unreadable until the old private key/passphrase is recovered.
- Current destructive admin reset is not the v2 default.

**Device stolen:**

- Locked device exposes cached public metadata/ciphertext but should expose no unlocked private key or plaintext.
- Unlocked device must be treated as compromised: manual lock cannot be invoked remotely with guaranteed effect, and already displayed/exported plaintext cannot be recalled.
- Member uses sign-out everywhere/account lock and revokes the device. Server stops future sync for the bound session/device.
- Rotate future-conversation keys if compromise is credible. Static PGP rotation cannot prevent an already copied old private key from decrypting old recorded ciphertext.

**Device revoked:**

- Server denies new backup, transfer, ciphertext, receipt, and send operations for that device/session.
- Other devices receive a security notice; new enrollment requests from the revoked device fail.
- Old public keys remain available to verify/decrypt history. Revocation is not retroactive memory erasure.

**All devices lost:**

- With chat passphrase: download encrypted backup on a replacement device and recover all PGP history.
- Without chat passphrase but with an independent encrypted export: same requirement—the export's passphrase is still needed.
- Without passphrase/export/unlocked device: old PGP history is unrecoverable; future messaging can restart with a new key while preserving old records.
- For a future ratcheted protocol, server ciphertext and public prekeys alone may not reconstruct deleted ratchet state. All-device loss can therefore lose forward-secret history unless a separate encrypted history-backup design is chosen.

---

## 5. Key discovery, verification, and trust

### 5.1 Account-key binding

The backend binds a public key version to the immutable TRS profile UUID, not a display name, username, Discord identity, or email. Server functions require an active member session and authorized key lifecycle operation. Clients recompute the fingerprint and check that the signed message sender UUID and key-version ID match the directory record.

A server-controlled directory can still attempt substitution or a partitioned view. Client recomputation detects inconsistent rows, not a consistent malicious replacement. Manual verification and change detection reduce that risk; append-only auditing improves accountability but does not alone prove one global directory view.

### 5.2 Trust states

- **Unverified / first seen:** normal sending may be allowed after recording first-seen state, with an unobtrusive “Encryption active” status. Do not show a scary warning for every new contact.
- **Manually verified:** member compared the fingerprint/safety code through an independent channel. Never set automatically.
- **Changed / review required:** active fingerprint differs from the remembered one. Pause sending to the unexpected key; preserve drafts in memory and offer details, contact verification status, and explicit accept/reject actions.
- **Revoked/retired:** do not use for new encryption. Retain for old signature verification and label historical status accurately.
- **Blocked:** member rejected the key. Never auto-clear.

### 5.3 Changed-key handling

A changed key may be legitimate rotation, recovery after passphrase loss, an admin action, or server compromise. The UI must not decide which. It should show old/new fingerprints, server event time/reason if present, and whether the member verified the old key. Accepting the replacement is explicit and recorded locally. If the change affects a forward-secret conversation, require protocol-specific reauthentication rather than silently creating a replacement session.

### 5.4 Transparency and audit options

Phase one: authenticated members can read an append-only public key-event history containing key versions, fingerprints, timestamps, and lifecycle reason categories. Restrict administrative actor details where they expose staff information.

Later option: an independently witnessed transparency log or signed consistency proofs. A plain database append-only table is not a complete transparency system because a service-role attacker can rewrite it or show different views to different members. Do not advertise “key transparency” until fork/consistency detection is actually designed and tested.

---

## 6. Protocol options

### 6.1 OpenPGP improvement path — recommended now

**Benefits:** preserves all current keys/messages and exports; current browser implementation and tests are reusable; server-encrypted backup already supports history recovery on any device; no new messaging protocol is required.

**Improvements:** client fingerprint recomputation, sender public key derived from unlocked private key, versioned keys/backups, non-destructive rotation, contact keyring, changed-key blocking, better errors, stronger backup KDF after compatibility testing, and optional AEAD/v6 formats only after interoperability tests.

**Limits:** static long-term keys have no forward secrecy and no post-compromise recovery for recorded messages. Rotation limits future use of a compromised key but does not protect old ciphertext. OpenPGP metadata remains visible to the server. Argon2 backup protection reduces offline guessing cost advantage but cannot rescue a weak passphrase.

The installed library documents that AEAD is behind a flag and can break compatibility with other OpenPGP implementations. Therefore v6/AEAD is a separate opt-in format gate, not a silent global configuration change.

### 6.2 Signal Protocol / Double Ratchet family — candidate for future direct messages

The Double Ratchet derives evolving message keys, and the Sesame specification addresses asynchronous multi-device session management; these are relevant to TRS direct messages ([1](https://signal.org/docs/specifications/doubleratchet/), [2](https://signal.org/docs/specifications/sesame/)). A real implementation also needs initial key agreement, identity authentication, prekey distribution, skipped-key handling, secure state deletion, device sessions, and storage consistency. Implementing those pieces from TRS code would be unsafe.

The official `libsignal` repository provides Java, Swift, and TypeScript wrappers around Rust, but states that use outside Signal is unsupported and APIs/bridge layers may change. That makes it a candidate for a pinned Android/Desktop evaluation, not a claim of drop-in browser support ([3](https://github.com/signalapp/libsignal/blob/main/README.md)). Any browser library/wrapper must pass maintenance, provenance, audit, test-vector, and compatibility review. Do not use abandoned or unreviewed JavaScript ports merely because their API is convenient.

**Multi-device:** normally one protocol identity with per-device sessions; every recipient device needs its own session/ciphertext. Device history is not automatically synchronized by the ratchet.

**Backups:** ratchet state and deleted message keys are deliberately poor long-term backup material. A plaintext history backup encrypted to a static recovery key reintroduces a static-key history compromise path. Device-to-device history transfer or an explicitly accepted encrypted history vault is a product/security tradeoff, not a free feature.

**Groups:** Sender Keys or another vetted group construction is required; naively fanning out direct messages has different scaling and membership semantics. This does not automatically apply to existing community chat.

### 6.3 MLS — candidate for future private groups, possibly two-member groups

MLS is standardized for asynchronous group key establishment and is designed for forward secrecy and post-compromise security ([4](https://www.rfc-editor.org/rfc/rfc9420.pdf)). Its architecture leaves important Delivery Service and Authentication Service decisions to the application ([5](https://www.rfc-editor.org/rfc/rfc9750.html)). OpenMLS documents that forward secrecy also depends on deleting old key material while retaining enough state for late messages ([6](https://book.openmls.tech/forward_secrecy.html)).

MLS is attractive if private group conversations become a requirement. It adds group epochs, key packages, commit ordering, membership changes, delivery-service semantics, and substantial client-state requirements. OpenMLS is Rust; a browser Wasm wrapper would itself need review and must not be a homemade protocol layer. For two-person TRS messages, Signal-family protocols are the more direct candidate; for future private groups, MLS deserves a prototype.

### 6.4 Migration and interoperability rules

- OpenPGP, Signal-family, and MLS messages are not wire-compatible. Use explicit protocol adapters and conversation capabilities.
- Never transcode or re-encrypt old messages on the server; it cannot read them.
- Keep old PGP conversations readable indefinitely. Existing PGP history can remain read-only after a pair upgrades.
- Negotiate new conversations by explicit protocol capability. Never silently fall back from a forward-secret conversation to PGP when a prekey, device, or library fails.
- If mixed old/new application versions must coexist temporarily, use a short, visible compatibility window. A legacy PGP fallback is a downgrade decision, not an invisible AKMS feature.
- Forward secrecy applies only to messages actually protected by the forward-secret protocol, and only when implementations delete old keys correctly.
- A pinned, bundled Android client can reduce trust in continuously web-delivered crypto code. A WebView that always loads the latest website still trusts website delivery.

**Recommendation:** complete AKMS on OpenPGP first. Then run a time-boxed library/platform spike for forward-secret direct messages, with MLS evaluated separately if private groups become essential. No protocol cutover without a separate owner-approved design and independent cryptographic review.

---

## 7. Proposed data model and backward-compatible migration

Nothing below is applied. Names are planning identifiers and should be finalized through normal Lovable Cloud schema review.

### 7.1 Additive server tables/columns

**`pgp_key_versions`**

- `id uuid PK`, `user_id uuid`, `version integer`, `public_key text`, `fingerprint text`.
- `status` (`active|retired|revoked`), `created_at`, `retired_at`, `revoked_at`, `supersedes_id`.
- Unique `(user_id, version)`, unique fingerprint, one active version per user.
- Active-member SELECT; writes only through authorized lifecycle RPCs. Keep restrictive active-session/feature policies.

**`pgp_key_backups_v2`**

- `key_version_id PK`, `user_id`, `encrypted_private_key`, `passphrase_hint`, `backup_format`, `created_at`.
- Owner-only SELECT; authorized owner workflow writes. Never grant other members/admin browsers private backup access.
- Existing `pgp_key_backups` remains intact and readable as v1 fallback.

**`pgp_key_events`**

- Append-only public lifecycle events: owner, key version, event type, old/new fingerprint references, server timestamp, reason category.
- No private keys, passphrases, hints, plaintext, IP addresses, or unnecessary staff notes.

**`messaging_devices` and optional `messaging_device_transfers`**

- Device: UUID, owner, label, bound website session ID, status, created/last-seen/revoked metadata, optional public transfer-key version/fingerprint.
- Transfer: request UUID, source/target device, target public key, encrypted envelope, format, expiry, single-use completion/revocation status.
- Only the owning member's active sessions can read private device/transfer rows. Public key directory readers do not need another member's device backup/envelopes.
- Server checks revoked status; client checks alone are insufficient.

**`pgp_messages` additive fields or an adjacent v2 event table**

- Nullable `format_version`, `sender_key_version_id`, `recipient_key_version_id`, `kind`, `reply_to_id`, and signed client send time. Existing rows remain v1 with null/new defaults.
- Duplicate signed values remain inside ciphertext; columns are indexing/routing aids, not trust roots.
- Preserve current UUID idempotency and participant RLS.

**Optional `pgp_conversation_reads`**

- `user_id`, peer/conversation, last-read message/event ID, server read timestamp.
- Owner/participant-only access. Adds read-activity metadata and therefore requires an explicit owner choice.

### 7.2 Local-only structures

- IndexedDB public contact keyring and directory sync cursor.
- Optional ciphertext cache and encrypted outbox.
- Optional non-secret device UUID/label.
- No plaintext previews, decrypted search index, passphrase, unlocked key, or unencrypted private transfer key.

### 7.3 Migration sequence

1. Capture exact counts and fingerprints for existing public keys, backups, resets, and messages; take a verified backup/export before schema work.
2. Add v2 tables/columns without changing v1 constraints or deleting rows.
3. Backfill every current public key as version 1 and every current backup as its version-1 backup. Recompute every fingerprint from armored material; quarantine mismatches for owner review rather than “repairing” keys automatically.
4. Verify one-to-one backfill counts and sample decrypt every available fixture/account class without logging plaintext.
5. Deploy dual-read clients: v1 table/fallback plus v2 directory. Keep current registration behavior until dual-write validation passes.
6. Enable dual-write registration transactionally: current compatibility rows plus v2 version/backup/event rows. Failure must roll back the whole operation.
7. Switch v2 clients to versioned reads. Keep v1 decrypt permanently. Monitor for missing key versions and fallback rates.
8. Only after all supported clients understand versions, enable non-destructive rotation. Old clients must never be exposed to an active key they cannot use.
9. Future destructive removal of old tables/constraints, if ever desired, is a separate migration after published-site verification and another backup. It is not part of AKMS launch.

### 7.4 Rotation and reset compatibility

- Initial migration does not rotate anything; current key becomes active version 1.
- Rotation adds a version and backup, marks the old version retired, and updates the compatibility current-key pointer only under the client-capability gate.
- Decryption tries the indicated own key version; legacy v1 fallback uses original key material. Verification can use retired/revoked historical public keys.
- v2 admin/member recovery marks a key revoked/retired and preserves old backups/messages. The existing `admin_reset_pgp_keys` cascade must not be used as the v2 rotation mechanism.
- Account deletion and legal retention are separate owner decisions. Current cascades can delete both parties' history; changing that behavior requires a dedicated retention design, not an incidental AKMS migration.

---

## 8. UX flows and screen/component proposal

### 8.1 Main screens

**Conversation list**

- Search people/conversations, avatar/display name, last activity, unread badge, encrypted/locked preview state.
- New conversation uses member directory/friends; public-key discovery is invisible.
- Skeleton loading, empty state, reconnecting/offline state, and retry errors that do not imply history was deleted.

**Thread**

- Responsive list/thread layout modeled on the existing community chat presentation.
- Date separators, grouped messages, local/server timestamp distinction where useful, delivery/read state if enabled, signed replies, and load-older pagination.
- Composer supports Enter to send and Shift+Enter for newline, character limits, pending/retry state, and accessible labels.
- Plaintext is rendered through React escaping, never raw HTML.

**Automatic setup/recovery**

- Existing member: “Unlock messages with your message recovery passphrase”; no PGP terminology required.
- New member: generate keys locally in a Web Worker where supported, show progress, and require a recovery passphrase or generated recovery kit. Never block the entire portal if messaging setup fails.
- New device: offer “Use recovery passphrase” and, if available, “Approve from another device.” Explain when the old device must be online/unlocked.
- Recovery export remains available as an encrypted file; it is not presented as a readable private key.

**Security details**

- Unobtrusive lock icon/status for normal encrypted state.
- Fingerprints and key history under an advanced details panel, not the main composer flow.
- Real anomaly alerts only: fingerprint mismatch, unexpected active-key replacement, signature/identity failure, revoked device attempting access, or unrecoverable version.
- Device list with labels, last activity, revoke action, and explicit consequences.

### 8.2 Proposed components

- `ConversationList`, `ConversationListItem`, `MessageThread`, `MessageBubble`, `DateSeparator`, `MessageComposer`.
- `MessagingUnlockGate`, `DeviceEnrollmentDialog`, `RecoveryPassphraseDialog`, `DeviceManager`.
- `KeyChangeReview`, `SecurityStatusDetails`, `MessageErrorState`.
- AKMS hooks/services remain separate from visual components so crypto behavior can be tested without rendering.

### 8.3 Accessibility and performance

- Full keyboard operation, visible focus, semantic lists/articles/forms, labelled icon buttons, screen-reader announcements for send/failure/unlock/key anomaly, and no color-only security state.
- Respect reduced motion, zoom/reflow, mobile safe areas, and 44px-class touch targets where practical.
- Decrypt in bounded batches or a worker; avoid decrypting every message on every five-second poll as the current route does.
- Paginate by stable cursor, cache ciphertext incrementally, cancel stale crypto operations, and prevent listener/timer duplication.
- No service worker is assumed. Offline UI must distinguish cached content from unavailable network state.

---

## 9. Threat model and tradeoffs

| Threat | Impact in current/target PGP design | AKMS mitigation | Residual risk |
|---|---|---|---|
| Malicious/compromised website JavaScript or XSS | Can steal passphrase, unlocked keys, drafts, and plaintext | CSP and dependency hardening reduce injection; minimal secret lifetime; bundled pinned client can reduce delivery trust | No browser architecture can protect secrets from code already executing maliciously in the same origin. TLS/obfuscation do not solve this. |
| Service-role/database compromise | Reads metadata, encrypted backups, hints, ciphertext; can attempt key substitution/drop/reorder/misdate | Client fingerprint checks, historical keyring, signed envelopes, changed-key blocking, append-only events | A consistent malicious directory replacement or hostile served code remains possible without independent verification/transparency. |
| Stolen encrypted backup/database snapshot | Unlimited offline passphrase guessing; hint may help attacker | Strong passphrase/recovery kit; stronger library-supported Argon2 after tests; avoid revealing hints | Weak passphrases remain crackable; static PGP history has no forward secrecy. |
| Stolen locked device | Cached metadata/ciphertext and possibly encrypted backup | Existing privacy/PGP locks, six-hour sessions, revocation, sign-out everywhere | Browser-profile/OS compromise may bypass application assumptions. |
| Stolen unlocked device | Reads/copies keys and history; can send as member | Manual/idle/hidden locks, remote session/device revocation for future sync, rotation for future messages | Remote revocation cannot erase copied keys/plaintext or protect static-PGP history. |
| Malicious admin reset | Current version deletes both sides' history | v2 non-destructive revocation/rotation, owner-only controls for admin targets, audit and peer/member notices | Admin can still deny service; service role remains more powerful than admin UI. |
| Network/server traffic analysis | Reveals participants, times, sizes, frequency, device/read activity | Minimize optional receipts and device metadata; no plaintext push previews | Padding/sealed sender are not provided; metadata remains exposed. |
| Malformed ciphertext/key | Resource exhaustion, crashes, misleading errors | Strict sizes/schemas, bounded batches/workers, fail closed, retain ciphertext | Library vulnerabilities still require update monitoring. |
| Offline/retry race | Duplicate sends, lost drafts, false delivery | Stable UUID idempotency, explicit server acknowledgement, encrypted outbox only | Server acknowledgement is not recipient read receipt. |
| Local shared browser | Next TRS user could see prior social graph/cache | Account-namespaced public cache and full clear on sign-out/account switch | Device OS/browser history is outside TRS control. |

Additional tradeoffs:

- Read receipts and device last-seen times improve UX but increase behavioral metadata.
- Indefinite ciphertext retention aids recovery but increases the amount exposed to a future key compromise.
- Encrypted history backups improve recovery from all-device loss but can weaken the practical benefit of forward secrecy if a static recovery key later leaks.
- Public contact keyring synchronization is safe to rebuild; synchronizing private verification decisions requires separate E2EE design.
- Admin recovery cannot recover a lost passphrase. Any feature claiming otherwise would require staff-accessible key escrow and a fundamentally different threat model.

---

## 10. Phased implementation, tests, rollback, and release gates

### Phase 0 — decisions and fixtures (documentation/approval only)

**Work:** approve scope, terminology, retention behavior, recovery expectations, and current-session invariants. Freeze representative v1 keys/ciphertext fixtures without plaintext secrets in source control.

**Acceptance:** owner accepts that static PGP lacks forward secrecy, passphrase recovery remains mandatory baseline, and current destructive reset is not the v2 default.

**Rollback:** documentation only.

### Phase 1 — safe reversible PGP/AKMS hardening (code only)

**Work:** recompute fingerprints; derive self-encryption public key from unlocked private key; split error classes; add v1 adapter and orchestration boundaries; fix hint validation on every path; add strength guidance; reduce repeated decryption/polling where possible without schema changes.

**Tests:** frozen v1 fixtures; wrong/mismatched keys; forged sender/metadata; self-decryption; no storage/cache plaintext; lock cleanup; listener counts; error accessibility.

**Rollback:** revert code; existing schema/data remain authoritative and compatible.

**Gate:** all current PGP tests plus new regression tests, typecheck/build, two-account browser recovery and send/read checks.

### Phase 2 — additive versioned directory and backups (schema approval required)

**Work:** add/backfill versions, backups, events; dual-read then transactional dual-write; nullable v2 message metadata.

**Tests:** exact before/after counts; all fingerprints; no missing backups; v1 fallback; duplicate registration; concurrent registration/rotation; RLS anonymous/cross-member/locked/muted/tier cases; old ciphertext unchanged.

**Rollback:** code can return to v1 reads while v1 compatibility rows remain authoritative. Leave additive tables in place. Do not roll back after v2-only writes unless the rollback client retains v2 read support.

**Gate:** verified backup/export, migration rehearsal on a draft, no count/fingerprint mismatch, owner approval for production migration.

### Phase 3 — contact keyring, trust, and rotation (schema + behavior gates)

**Work:** local public keyring, first-seen state, manual verification, previous fingerprints, changed-key send block, non-destructive rotation and member/admin notices.

**Tests:** first use; legitimate rotation; malicious replacement; revoked old key; old signature verification; old-message decryption after rotation; cache rebuild; account-switch cache clearing; reset preserves history.

**Rollback:** disable rotation and v2 sending while retaining new reader. Existing old keys/backups/messages remain. A client rollback that discards v2 decryption is not safe after v2 messages exist.

**Gate:** two-account PC/mobile tests for rotation and anomaly handling; no silent trust; accessibility review; owner explicitly enables rotation.

### Phase 4 — multi-device enrollment and recovery (security design approval required)

**Work:** device registry/session binding, revocation enforcement, passphrase re-wrap while healthy device exists, optional single-use device transfer with vetted standard library/profile.

**Tests:** new PC with passphrase and no old device; old/new device approval; wrong comparison code; replayed/expired transfer; revoked device denied server-side; stolen unlocked device scenario; lost passphrase with/without healthy device; all devices lost; refresh/tab-close re-unlock; no unencrypted secret persistence.

**Rollback:** disable transfer and registry-dependent convenience while preserving passphrase recovery. Additive device rows can remain. Never remove old backups as rollback.

**Gate:** independent review of transfer/wrapping design, real two-browser/two-account tests, server-side revocation proof, documented recovery consequences. If no vetted transfer design passes, release passphrase recovery only.

### Phase 5 — professional UX and optional metadata (additive)

**Work:** conversation list, unread counts, previews, in-memory search, pagination/date separators, responsive composer, offline/error states, optional replies/receipts/edit events.

**Tests:** large-history performance; out-of-order/duplicate events; stale decrypt cancellation; offline reconnect; encrypted outbox; keyboard/screen reader; mobile/desktop; no plaintext notifications/logs/cache.

**Rollback:** feature-flag receipts/edit/reply UX; core v1/v2 send/decrypt remains. Read-cursor tables can remain unused.

**Gate:** product accessibility/performance acceptance and explicit metadata choice for receipts.

### Phase 6 — forward-secret protocol spike (separate plan; no production migration)

**Work:** evaluate maintained libsignal-compatible and OpenMLS options on actual target platforms; verify browser/Android support, audits/provenance, test vectors, prekey/delivery service, multi-device, state storage, recovery, groups, and operational cost.

**Acceptance:** written protocol/library selection, external cryptographic review, working disposable-account prototype, explicit history-recovery model, no silent PGP downgrade.

**Rollback:** prototype only; PGP remains production. Production cutover and any deprecation need another plan and owner approval.

### Cross-phase release gates

- Existing key, backup, and message counts never decrease during non-destructive phases.
- Every existing v1 fixture decrypts after each migration.
- No forced key regeneration and no destructive admin reset.
- Full targeted tests, project tests, typecheck, build, and signed-in browser flows pass in the implementation turn.
- Anonymous, cross-participant, revoked, muted/banned, expired-session, and tier-denied access tests pass against real database policies.
- Secret-storage audit covers React Query, IndexedDB, both Web Storage types, cookies, URLs, console/logging, downloads, notifications, and error reporting.
- Backup and restore drill completed before production schema changes.
- Preview and published site distinguished; live claims require published-site verification.
- Destructive actions, old-table removal, retention changes, and protocol deprecation always require separate explicit owner approval.

---

## 11. Risks, open questions, assumptions, and owner decisions

### Highest risks

1. **Endpoint/code trust:** polished AKMS cannot protect against malicious served JavaScript or an unlocked compromised device.
2. **False trust automation:** “automatic verification” must mean recomputation/consistency checks, not automatic acceptance of replacements.
3. **Recovery expectation:** members may assume staff can recover a lost passphrase; UX must correct that before key creation.
4. **Rotation compatibility:** enabling new keys before every supported client understands versions can make messages unreadable.
5. **Destructive legacy reset:** reusing current reset would violate the no-history-loss requirement.
6. **Forward-secret recovery:** ratchet/MLS history recovery is harder than static PGP backup and must not be promised before a working design.
7. **Metadata growth:** devices, unread cursors, receipts, and timestamps improve UX while increasing sensitive activity records.
8. **Performance:** current full-directory/full-history loading and repeated thread decryption will not scale to a polished messenger without incremental design.

### Owner decisions required before implementation

- Product naming: replace visible “PGP” with “Messages” while retaining technical details under Security?
- Recovery: member-chosen passphrase, generated high-entropy recovery kit, or both? May an existing unlocked device approve a passphrase change?
- Trust: allow ordinary first-use sending as `unverified`, or require manual verification before first send? Recommendation: allow first use, block unexpected changes.
- Trusted devices: may any future option keep encrypted device capability across refresh without requiring the passphrase? Recommendation: defer; current re-unlock rule remains.
- Read/delivery receipts: accept additional activity metadata? Recommendation: server storage acknowledgement by default; receipts opt-in.
- Edits/tombstones: include append-only edit/hide events, or keep messages immutable initially? Recommendation: replies first; edits/tombstones later.
- Retention: should v2 admin reset preserve ciphertext indefinitely, and should account deletion continue deleting both participants' history? Needs legal/privacy review.
- Community chat: confirm it remains separate moderated plaintext chat; private group E2EE would be a different project.
- Forward-secret platform: browser-only, bundled Android, or both? This determines viable maintained libraries.
- Notifications: confirm no plaintext message previews in push/email/Discord notifications.

### Assumptions

- Direct messages are text-only initially; attachments require a separate encrypted-file design.
- Staff-created member accounts, immutable profile UUIDs, membership feature access, active-session checks, and device safety remain in force.
- Existing public keys/backups are valid unless fingerprint verification proves otherwise; mismatches are quarantined, not automatically repaired.
- Existing members retain their current chat passphrase and keys; no migration job needs plaintext or unlocked keys.
- No Matrix private chat is reintroduced.
- Community/group chat and social membership features remain first-class and are not deferred behind the forward-secret research track.

### Recommended immediate next authorized task

Implement **Phase 1 only** after owner approval: client fingerprint recomputation, safer self-encryption, clearer anomaly errors, and legacy-adapter boundaries with frozen v1 regression fixtures. It is reversible, requires no schema change, and creates the foundation for every later AKMS phase without risking existing messages.
