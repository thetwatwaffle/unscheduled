# Editable benefits and weekly feedback

- Admins edit proposed benefit lists at `/admin/membership-benefits`, linked from Membership access. Save/Discard are per tier. Stored lists appear on the member Membership page; paid memberships remain inactive and benefit wording does not alter permissions or implement undeveloped capabilities.
- Every signed-in member, including admins and staff, receives a required feedback dialog after completing the member agreement. First response is requested immediately; subsequent prompts become due exactly seven days after the last saved response. On return, overdue members respond once, not once for every missed week.
- Nonempty responses up to 4,000 characters are accepted, including None, N/A and No Comment. Database validation rejects blank submissions; a per-account lock prevents concurrent submissions and request IDs make retries idempotent.
- Admin Inbox counts unreviewed responses and links to `/admin/feedback`. Admins can mark responses reviewed and view history. Members can read only their own responses; review operations and benefit edits require an active admin session. No application/order alerts or Discord notifications were added.
- Feedback is an accessible modal with focus trapping and no escape/outside-click dismissal. A feedback-check outage does not sign users out or block recovery pages. The weekly requirement is enforced in the website UI; unrelated business endpoints are not repurposed as feedback gates.

## Verification
- Temporary confirmed account completed the agreement and encountered the prompt; whitespace was rejected; N/A was saved, survived reload, and was read and marked reviewed in the admin page.
- Two proposed Privileged benefits were saved and read back through Membership, then removed.
- Test response was backdated seven days: prompt returned and No Comment was saved.
- Real authenticated database requests confirmed blank rejection, early second-submission rejection, idempotent retry, denial of member review actions and member benefit writes.
- Ordinary member navigation to admin feedback returned to Vault.
- Mobile (384×681) prompt, benefits and review screenshots and desktop seven-day prompt inspected. No browser errors observed.
- 257 website tests passed, including concrete seven-day and accepted-response tests. Preview build passed.
- Test-only feedback, agreement and elevated permissions were removed. No memberships, charges, wallet state, or existing access minimums were changed.