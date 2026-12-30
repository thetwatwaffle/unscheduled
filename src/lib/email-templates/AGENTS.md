# Email templates

- Auth emails use the six managed templates and SDK verification under /lovable/email/auth; member access middleware must bypass /lovable/ so service credentials are not mistaken for member sessions.
- Every email is built only from kit.tsx (EmailShell plus its blocks): templates hold wording and props, never their own colours, layout or pictures. Why: the owner wants one master design, so a change in the kit restyles every email.
- The kit paints a full-width black table inside a white Body, and pictures are Lovable Assets under src/assets/email addressed by the full trshub.info origin. Why: mail apps need absolute picture addresses, and the black must not depend on Body styling that some apps strip.
- No tracking pixels, analytics or click-tracking links, and no member content beyond what a template already carries. Why: TRS emails must stay private.
