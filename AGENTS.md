<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- AI diagnostics require active admins, workspace-allowed models, and untrusted-data prompts; never execute commands or change wallet state.

- Store uploaded page artwork as Lovable Assets JSON pointers; only the derived favicon lives in public, keeping binary media out of the repository.
- Membership applications use a public validated server function for insert-only submission; browser roles have no table access, so applicant details remain private and review happens in Lovable's Database view.
- Keep the shared application schema browser-safe and validate it again in the server function; use request UUIDs to make retries idempotent.
- Keep the website membership agreement on its own public route; open application links to it in a new tab so reading it does not discard unsent answers.
- Application notifications send synchronously through the managed email helper only after a new private submission is saved, with a fixed owner recipient and request-based idempotency; email failures must not discard applications or log their answers.
- Member authentication resolves normalized display-name usernames only inside a rate-limited server login boundary; return sessions, never email lookups, so username login survives verified email changes without exposing member addresses.
- Username edits use self-only RLS and a trigger-owned counter; retain account and chat identities.
- Separate PGP chat uses browser-only OpenPGP encryption/signatures, immutable member public keys, owner-only encrypted backups and participant-only ciphertext; unlocked keys/plaintext stay outside query caches and storage, because site-data clearing must not lose the backed-up key and staff must not read messages.
- Staff provision confirmed accounts with random non-deliverable email aliases and immutable profile identifiers; disable public signup and validate the caller's protected user_roles row before privileged account creation.
- Keep one root auth subscriber and the client-only protected layout; clear private query caches before sign-out, and require the current password for signed-in password changes.
- Bootstrap owner access by explicitly assigning a protected user_roles row to the confirmed owner account; never grant privileges from email addresses, email changes, or user-editable metadata.
- Security levels (admin > moderator > staff > member) live only in user_roles: every account keeps a member row plus at most one elevated row; only admins change levels, never their own, so an admin can't lock themselves out.
- TRS Markets is members-only (under _authenticated) and reads/writes through the browser client with RLS; vendor status is a vendors row that only admins add or remove, separate from security levels, so being a vendor never grants staff powers.
- Market images live in the private "market" bucket under each vendor's user-id folder and are shown via short-lived signed URLs, because the workspace blocks public buckets.
- Qualify storage.objects.name inside policy subqueries to avoid vendor-name shadowing; refresh signed photo URLs before expiry.
- Track market image references with database triggers and private inventory; managed daily cleanup claims unused paths before Storage API removal, preventing reattachment races.
- USD-cent prices; coins display-only; shipping once per vendor order (market-math.ts).
- Orders only via place_market_order RPC; hourly cron erases buyer PII after 10 days.

- Market taxonomy uses admin-managed category/subcategory tables with a composite product foreign key and write validation; existing uncategorized listings stay readable while all new saves require a matching pair.
- Product search uses an authenticated security-invoker database function for literal name matching and combined filters; rating is the average review score, price sorting uses the lowest listed option, and batched reads keep all results on one page.

- Moderation actions are authenticated server functions that compare protected actor and target roles, forbid self/peer/upward actions, and hard-delete auth accounts only after durable restriction tombstones deny stale JWTs.
- Every member table and market storage operation has a restrictive active-session policy; mute expiry and token cutoffs are checked in the database, not just browser controls.
- Visitor IP enforcement trusts only validated Cloudflare connecting-IP headers, stores observed IPs privately, gates server requests and client navigation, and never accepts a client-selected IP to ban; missing verified IP disables IP-ban actions.
- Root session enforcement checks access on navigation/focus and every ten seconds, clears private caches before local sign-out, and preserves the managed auth layout and single auth subscriber.
- Member time uses visible authenticated-route heartbeats and bounded database-clock interval unions per account; admin-only RLS totals prevent public exposure and overlapping tabs cannot inflate time.
- Member-visible profile fields live separately from login profiles; owner-column grants protect edits, friends are private unilateral lists, and per-tab visible-session heartbeats expire presence after one minute.
- Private messaging is PGP-only (/pgp-messages); Matrix was retired from website code and /messages redirects there, so never reintroduce a second private-chat stack without owner approval.
- Discord links: staff-only set_member_discord_link; never a login.
- Group chat: category > channel > thread, trigger-enforced; admin-only writes.
- Cancel orders only via cancel_market_order RPC (atomic refunds).
- Agreement rule ids/version mirror accept_member_agreement; bump together.
- Store policies save via save_vendor_store_policies; Inbox derives from live rows.
- Admin renames: service-role edits skip the username-change counter.
- Sign-in IP history: loginMember records via service-only record_member_login (prunes >180 days on each insert, no cron); RLS lets members read their own rows and only is_site_owner()/the single officer in login_security_settings read all. New-address flags are advisory and computed in login-history.ts.
- Emergency sign-in: loginMember sends 6–8 digit candidates to service-only try_emergency_pin_lock; a matching PIN locks, never wrong guesses or "help". Locks deny member_session_active/sessionStatus; admin locks stay owner-only. Legacy short codes stay device-only.
- Device safety: session max age, lockdown exemption and PIN rules live in src/lib/device-safety.ts and must match member_session_active/touch_member_session in the database; lockdown credentials are SITE_LOCKDOWN_* secrets checked only inside loginMember. Why: browser checks alone can't stop a copied token.
- PGP key resets: only via admin_reset_pgp_keys (admin, never self, admin targets owner-only, logged in pgp_key_resets); it cascades the member's ciphertext. Passphrase hints live on the owner-only backup row; every hint save is checked in the browser against the verified current passphrase (pgp-hint.ts). PGP v1 wire format is frozen (src/test/fixtures/pgp-v1.json): recompute directory fingerprints before encrypt/verify, self-encrypt to the unlocked key's public half, and go through pgp-crypto adapters. Why: never trust server key rows blindly or break old messages.
- Assistant connection (MCP): tools live in src/lib/mcp, are owner-only (same accounts as is_site_owner), read-only and return totals via mcp_admin_* database functions; member_session_active rejects OAuth-client tokens (client_id claim) so outside tokens never reach member tables. Why: an assistant token must not become a member session. Never add tools returning member content without owner approval.
- Invite links: who may create them, the cap and the 24h life live only in src/lib/invite-rules.ts; account_invites is service-role only, stores token hashes, and redeemInvite must claim before creating the account and mark used after. The token rides in the URL hash. Why: single use must hold under races and tokens must not reach logs or visit records.
- Invite management lives at /admin/invites and reuses InviteLinks; navigation and the loader use inviteAllowance so discoverability never expands invite permissions.
