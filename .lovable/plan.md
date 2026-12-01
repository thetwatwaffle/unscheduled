# TRS Live Chat

## What members will get
- A **Chat** link inside the member website, with separate **Community** and **Private messages** views.
- Member-only community rooms with saved history and live message delivery.
- One-to-one private conversations selected from the member directory or a profile.
- Existing member names, profile pictures, and active-now indicators.
- A mobile layout that switches between the conversation list and the selected conversation, rather than squeezing both together.

## Privacy and moderation
- **Private messages:** use end-to-end encryption from an established messaging protocol, not a custom encryption scheme. Messages are encrypted on members’ devices; neither TRS staff nor the chat host receives the keys needed to read message content.
- **Community rooms:** not end-to-end encrypted, so authorized staff can review conversations and remove inappropriate messages. Connections still use HTTPS, and rooms remain members-only.
- Participants can copy, screenshot, or voluntarily report private messages. Encryption does not hide conversation membership, timing, or all other metadata, and cannot protect a compromised device.
- A private-message report shares only the content the reporting member explicitly chooses to disclose; it does not give staff access to the rest of the conversation.
- Existing staff mute, moderator ban, and admin IP-ban rules continue to apply. Account restrictions must prevent chat access as well as website access; hiding the chat page alone is insufficient.

## Keys and recovery
- Private encryption keys stay on the member’s device, never in a readable profile field or staff-accessible storage.
- Offer encrypted key backup protected by a recovery key, plus verification of additional devices.
- Changing or resetting a website password does not automatically recover encrypted chat history. Members need a verified existing device or their recovery key; without either, old encrypted messages may be unrecoverable.
- Clear the active chat session on website sign-out and prevent private history from appearing under another account on a shared browser.

## Setup needed before implementation
The recommended foundation is **Matrix**, an established messaging system with browser encryption, device verification, and encrypted backups through its official SDK. [1](https://matrix-org.github.io/matrix-js-sdk/)

Matrix needs a separately hosted chat server; it is not a feature already supplied by the website’s current database. First choose and confirm a private managed hosting provider, price, and administrative access. **No paid service or external account will be created without approval.** If separate hosting is not acceptable, revise this plan before building rather than substitute homemade encryption.

## Implementation stages
1. Confirm hosting and validate its support for private, non-federated rooms, disabled public registration, browser access, encrypted backups, and administrative session revocation.
2. Connect existing staff-created TRS accounts to immutable chat identities without exposing member emails or requiring public signup. Keep website roles authoritative and validate restrictions before issuing chat access.
3. Add community rooms, live delivery, saved history, message removal, and mute/ban enforcement.
4. Add encrypted private conversations, device verification, recovery setup, and explicit reports.
5. Update website privacy disclosures to reflect the actual provider, stored metadata, community-message access, and encrypted-message limitations without rewriting the supplied agreement.
6. Test with separate member and staff accounts: delivery, reload history, nonparticipant denial, encrypted content at the host, new-device recovery, sign-out isolation, stale-session restrictions, and desktop/mobile layouts.

## Technical details
- Keep member pages under the existing protected TanStack layout and use the existing design tokens and controls.
- Load the browser Matrix SDK and its Rust/WASM encryption implementation after hydration; do not run browser cryptography during server rendering.
- Keep administrative chat credentials in Secrets, with privileged provisioning and access decisions behind authenticated server functions.
- Avoid duplicating private message plaintext into Lovable Cloud, logs, notifications, analytics, or email. Never claim end-to-end encryption until ciphertext-only storage and recipient decryption have been verified.
- Use bounded history loading, stable conversation URLs, idempotent sends, reconnect reconciliation, and subscriptions torn down on unmount.
- Do not use website presence as a substitute for revoking chat credentials; implement and test durable restriction propagation.

## Not included
Voice/video calls, public signup, public rooms, and custom cryptographic protocols.