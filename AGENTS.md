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

- Market taxonomy uses admin-managed category/subcategory tables with a composite product foreign key and write validation; existing uncategorized listings stay readable while all new saves require a matching pair.
- Product search uses an authenticated security-invoker database function for literal name matching and combined filters; rating is the average review score, price sorting uses the lowest listed option, and batched reads keep all results on one page.

- Moderation actions are authenticated server functions that compare protected actor and target roles, forbid self/peer/upward actions, and hard-delete auth accounts only after durable restriction tombstones deny stale JWTs.
- Every member table and market storage operation has a restrictive active-session policy; mute expiry and token cutoffs are checked in the database, not just browser controls.
- Visitor IP enforcement trusts only validated Cloudflare connecting-IP headers, stores observed IPs privately, gates server requests and client navigation, and never accepts a client-selected IP to ban; missing verified IP disables IP-ban actions.
- Root session enforcement checks access on navigation/focus and every ten seconds, clears private caches before local sign-out, and preserves the managed auth layout and single auth subscriber.
- Member time uses visible authenticated-route heartbeats and bounded database-clock interval unions per account; admin-only RLS totals prevent public exposure and overlapping tabs cannot inflate time.
- Member-visible profile fields live separately from login profiles; owner-column grants protect edits, friends are private unilateral lists, and per-tab visible-session heartbeats expire presence after one minute.
- Private messaging is PGP-only (/pgp-messages); Matrix was retired from website code and /messages redirects there, so never reintroduce a second private-chat stack without owner approval.
- Discord links: staff-only set_member_discord_link; account numbers live in member_discord_links (no browser grants, staff read via member_discord_id); never a login.
- Group chat: category > channel > thread, trigger-enforced; admin-only writes.
- Agreement rule ids/version mirror accept_member_agreement; bump together.
- Store policies save via save_vendor_store_policies; Inbox derives from live rows.
- Admin renames: service-role edits skip the username-change counter.
- Invite management lives at /admin/invites and reuses InviteLinks; navigation, the loader and server authorization use inviteAllowance plus the self-only account_invite_permissions grant so individual invite access never grants staff or owner powers.
- Use TanStack route splitting for authenticated UI and keep public routes eager; the shared pending fallback is member-only, and loaders/access checks stay in their original routes.
- Explicit public login links call login-location-warmup synchronously on same-tab clicks only; discard warm-up readings and retain fresh sign-in verification. Why: request browser consent during a user gesture without making the preliminary reading an access pass.
- The landing Log in link is LoginNoticeLink: a once-per-device notice, then a discarded background watch stopped by the sign-in reading or a time cap. Why: the watch must start inside the click and must never become an access pass or announce the check.

- Device unlock authority is a private Auth-session grant, never browser storage; successful password login creates its 20-minute grant through a service-only function after all login gates pass, and the client preserves it for first navigation. Keep eligible-session recovery separate from ordinary private access. Why: password login must not demand a second PIN, and removing a screen must never grant private access.
- Device unlock grants last 20 minutes and slide: `renew_privacy_session` extends only a still-valid grant while the member uses TRS, the client locks after 20 minutes hidden or idle, and a page lifetime revokes only when neither the per-tab marker nor another open tab shows the browser stayed open. Leaving the page or one failed status check never locks or unmounts it. Why: the owner relaxed the lock after a vendor lost unsaved shop edits when switching apps.
- Stage device enforcement with the private rollout settings; activate only after compatible clients are published and owner approval. Why: preview and published clients share Cloud.
- Optional passkey unlock uses server-verified WebAuthn with required user verification, exact trusted origins, session-bound single-use challenges and the existing unlock grants; setup/removal require the current code. Why: a biometric prompt or browser flag must never grant private access.
- Shipment review and dispute functions refuse callers who are the order's buyer or vendor, in the database; the UI only mirrors it via isIndependentOfOrder. Why: staff who trade must never release funds to themselves.
- Private evidence (order-shipping, vendor-applications) is fetched with the member's session through storage download and shown from object URLs after privateFileKind; never issue signed links for it. Why: access is rechecked on every open and nothing shareable outlives a removed role.
- member_has_feature_access answers only for the caller unless the caller is an admin; member_text_overrides reads go through can_read_page_text, which mirrors memberFeatureForPath, so change both together. Why: members must not learn others' access or wording of pages they cannot open.

- Field autosave uses serialized blur writes and owner-only member_form_drafts with active-session RLS; account credentials and listing/policy publication stay explicit, and passwords/PINs/PGP passphrases never enter drafts. Why: recover incomplete typing without changing sign-in details or publishing unfinished listings.

- The stand-alone Waffle Dash phone app lives in `expo/`: `expo/game/` holds copies of the web game's rule and drawing files, painted through `canvas2d.ts` (a Canvas-2D look-alike on Skia) so painters port without rewrites; it uses no TRS sign-in, database or payments and saves on the phone (`expo/lib/save.ts`). Why: the owner chose a separate game with its own accounts later, and digital goods in store apps must use in-app purchase, never the website's Stripe checkout.
- Store-policy private notes live in `vendor_store_policy_notes` (no browser grants) and are read only through `store_policy_notes()`; the old note columns stay empty. Invite redemption re-checks the issuer in SQL (`account_invite_issuer_allowed`, mirroring `inviteAllowance` and the owner list). Why: direct table reads must show members only what the pages show.
- `domutils` is forced to 4.x by `overrides` in both package.json files; nothing here calls it (emails only parse, the phone app never imports `react-native-svg/css`). Why: 3.x has no security fix; drop the override once the email packages and react-native-svg accept 4.x, and never rely on css-select's default adapter, which 4.x breaks.
