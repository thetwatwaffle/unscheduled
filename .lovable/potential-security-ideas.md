# Potential Security Ideas

Backlog of security-adjacent ideas that are **deliberately not implemented yet**.
Nothing in this file is a decision to build something. Each item records the
owner's interest, the limits of what it can actually deliver, and the condition
for revisiting it.

Ordering rule: items are grouped by when they may be considered. An item stays
in its group until the owner moves it.

---

## End-of-build / post-feature-freeze backlog

### Deferred: Production code obfuscation and reverse-engineering friction

**Status:** Deferred. Do not implement during active feature development.
**Recorded:** 2026-12-04 (owner request, documentation only).
**Revisit when:** the website build is complete, no further features are
planned, and the final security hardening pass begins.

**What the owner is interested in**

Selective, applied to production output only:

- JavaScript obfuscation on chosen bundles rather than the whole site.
- Aggressive minification of shipped client code.
- Withholding source maps from production (no publicly reachable `.map`
  files, no `//# sourceMappingURL` reference in shipped bundles).
- Code splitting so only the code a visitor actually needs is delivered, and
  proprietary client-side logic is not all present in one reachable file.
- Generally making the proprietary client-side implementation less
  straightforward to inspect, read and copy.

**Limits that must be stated in any plan or report**

- Anything delivered to the browser can be inspected at runtime. DevTools,
  the Network tab, breakpoints, and hooking built-in objects all remain
  available to a determined visitor regardless of how the source looks.
- Obfuscation is **deterrence and friction only**. It is not encryption, not
  a security boundary, and not a substitute for server-side enforcement. No
  secret, credential, key, privileged decision, access check, price rule,
  moderation rule, or anti-abuse control may ever rely on client code being
  unreadable. Authorization, RLS, rate limiting, and validation stay where
  they are, on the server.
- Private data and PGP material must never become more exposed as a side
  effect of bundling, splitting, or rewriting client code.

**Explicitly rejected techniques**

Do not reach for these. They harm accessibility, performance,
maintainability, and testing, and they defeat the site's own test suite:

- Excessive DOM nesting.
- Fake or decoy containers.
- Splitting text across elements to defeat reading it.
- Rendering letters as images.
- Canvas, iframe, or shadow-DOM tricks used to hide content.
- Dynamic DOM churn whose only purpose is to make inspection harder.

**Conditions before any implementation**

- Implementation waits until the website build is complete and the final
  security hardening pass, so current development stays readable and nobody
  has to work around obfuscated code while features are still being built.
- Compatibility checks required: the site must be verified working in the
  browsers and devices the community actually uses, including the Android
  app shell / PWA install path.
- Performance checks required: measure bundle size, parse/execute cost, and
  first-load behavior before and after; obfuscation that measurably slows
  the site is not accepted.
- Accessibility checks required: keyboard navigation, screen readers, and
  focus order must be unaffected.
- Source-map verification required: confirm no source maps are served
  publicly in production, and confirm that error reporting and debugging
  still work for the team (private, non-public symbolication if needed).
- The existing test suite, typecheck, and build must pass unchanged; tests
  run against readable code, not obfuscated output.
- Any change here touches build configuration and deployment output, so it
  needs the owner's explicit approval at the time it is scheduled, not now.

**Why it is deferred**

Keeping the code readable during development is worth more right now than
the friction obfuscation would add. Premature obfuscation makes debugging
slower, breaks tests that read the DOM and component structure, and hides
real bugs from the team while features are still landing.

---

## Notes

- This file records ideas only. Implementing anything in it requires a
  separate, explicit instruction from the owner.
- Related read-only assessments live in `.lovable/reviews/` and approved
  plans in `.lovable/plan/`.
