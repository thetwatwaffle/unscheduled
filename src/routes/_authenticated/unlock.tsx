import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated/unlock")({
  validateSearch: (search: Record<string, unknown>): { next?: string } => {
    const next = search["next"];
    return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") && !next.startsWith("/unlock") ? { next } : {};
  },
  head: () => ({ meta: [
    { title: "Unlock — The Reference Standard" }, { name: "description", content: "Unlock your signed-in TRS device." },
    { property: "og:title", content: "Unlock — The Reference Standard" }, { property: "og:description", content: "Unlock your signed-in TRS device." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: UnlockedRedirect,
});

// PrivacyLock mounts this only after server-verified unlock, before any private loader runs.
function UnlockedRedirect() {
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  useEffect(() => { void navigate({ to: next ?? "/vault", replace: true }); }, [navigate, next]);
  return null;
}
