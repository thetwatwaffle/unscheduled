# TRS Live Chat — Budget Hosting Review

## Community chat foundation
- Add a **Chat** page inside the members-only website using existing Lovable Cloud.
- Provide moderated community rooms, live message delivery, saved history, and a mobile conversation layout.
- Show existing member names and profile pictures beside messages.
- Provide message removal for authorized moderators and admins, with server-enforced permissions.
- Apply existing account restrictions to reading and sending chat messages, including stale signed-in sessions.
- Keep loading bounded, handle reconnects and failed sends, and prevent duplicate messages on retries.

## Privacy and costs
- Community messages are **not end-to-end encrypted**. Authorized staff can review them; access is restricted to active members.
- The owner approved Xeron Standard at €10/month only if the final recurring total, including currency conversion and payment fees, stays within US$14.99/month. No subscription has been started. Community chat also consumes existing Lovable Cloud usage; this is not a promise of zero operating costs.
- Update website disclosures to accurately describe saved community messages and staff access without rewriting the supplied agreement.

## Encrypted private messages — hosting pending
The owner wants both moderated community chat and encrypted private messages, has no existing hosting, and will consider a low-cost monthly subscription.

**Candidate:** Xeron Standard advertises €10/month including VAT, managed Matrix hosting, up to 100 users, 20 GB storage, hosted Element Web, weekly backups, and security updates. The €5 Starter plan only supports 20 users and does not cover the previously provisioned 53 member accounts. Source: https://xeron.be/en/matrix-hosting (checked December 1, 2026).

Before subscribing, confirm the final USD charge including currency/card fees is within $14.99, and validate administrative provisioning, disabled public signup, browser access, device verification/recovery, federation controls, and durable session revocation for TRS account restrictions. Advertised hosting features do not prove those integration controls. Conditional provider approval does not authorize an over-budget purchase or sharing account data with the provider before these checks pass.

Public-page review (December 1, 2026): Standard still advertises €10/month including VAT, 100 users, hosted Element Web, and user/room management. Federation is enabled on every plan; whether it can be disabled is not documented. API provisioning, disabling public registration, and programmatic session revocation are not confirmed. The Standard order page requires a customer sign-in, so the final checkout total cannot be inspected without an owner-controlled Xeron account. Ask the provider to confirm these controls before purchase; do not treat generic Synapse capabilities as proof that this hosting plan exposes them.

- **XMPP with Converse.js** supports OMEMO encryption but still requires an XMPP server.
- **Matrix** also requires a chat server and remains the preferred option for integrated encrypted private messages with device verification and recovery.
- Free public accounts are an alternative for separate external conversations, not an equivalent to TRS-managed accounts: TRS cannot revoke those accounts or guarantee website bans stop external messaging.
- Do not substitute custom encryption or label ordinary private database messages as end-to-end encrypted.
- Integrated encrypted private messages remain blocked until a suitable provider is approved and connected. Do not add a nonfunctional private-message view.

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