import { createFileRoute, redirect } from "@tanstack/react-router";

// Matrix private chat was retired; old links and bookmarks go to PGP messages.
// The legacy ?member= value is dropped because PGP messages has no recipient preselection.
export const Route = createFileRoute("/_authenticated/messages")({
  beforeLoad: () => { throw redirect({ to: "/pgp-messages", replace: true }); },
});
