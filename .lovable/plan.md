# TRS Live Chat — No Additional Hosting

## Build now
- Add a **Chat** page inside the members-only website using existing Lovable Cloud.
- Provide moderated community rooms, live message delivery, saved history, and a mobile conversation layout.
- Show existing member names and profile pictures beside messages.
- Provide message removal for authorized moderators and admins, with server-enforced permissions.
- Apply existing account restrictions to reading and sending chat messages, including stale signed-in sessions.
- Keep loading bounded, handle reconnects and failed sends, and prevent duplicate messages on retries.

## Privacy and costs
- Community messages are **not end-to-end encrypted**. Authorized staff can review them; access is restricted to active members.
- No separate hosting service or paid external account will be created. Chat still consumes existing Lovable Cloud usage; this is not a promise of zero operating costs.
- Update website disclosures to accurately describe saved community messages and staff access without rewriting the supplied agreement.

## Encrypted private messages — held
The owner wants both moderated community chat and encrypted private messages, but has no existing hosting and does not approve separately paid hosting.

- **XMPP with Converse.js** supports OMEMO encryption but still requires an XMPP server.
- **Matrix** also requires a chat server and remains the preferred option for integrated encrypted private messages with device verification and recovery.
- Free public accounts are an alternative for separate external conversations, not an equivalent to TRS-managed accounts: TRS cannot revoke those accounts or guarantee website bans stop external messaging.
- Do not substitute custom encryption or label ordinary private database messages as end-to-end encrypted.
- Integrated encrypted private messages remain blocked until an appropriate server is available. Do not add a nonfunctional private-message view.

## Technical details
- Keep chat under the existing protected TanStack layout and use existing design tokens and controls.
- Store community rooms and messages in application tables with RLS, explicit grants, and restrictive active-session policies.
- Use existing protected roles for moderation; do not introduce a separate source of account privileges.
- Use authorized live notifications without leaking message content or deleted-row data to unauthorized subscribers; tear down subscriptions and reconcile after reconnects.
- Add bounded message validation and send-rate limits enforced at the database/server boundary, not only in the browser.
- Clear private chat caches before sign-out and avoid message content in logs, analytics, or email.

## Verification
Test with separate real member and staff sessions: live delivery, saved-history reload, unauthorized access denial, message removal, role enforcement, muted/banned session denial, retry deduplication, sign-out isolation, and mobile/desktop layouts.

## Not included in this stage
Encrypted private messages, external chat accounts, attachments, voice/video calls, public rooms, and public signup.