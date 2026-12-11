import { useRouterState } from "@tanstack/react-router";
import { isMemberRoute } from "@/route-splitting";

export function MemberRouteLoading() {
  const loadingMemberPage = useRouterState({
    select: (state) => state.matches.some((match) => isMemberRoute(match.routeId)),
  });
  if (!loadingMemberPage) return null;
  return <div role="status" aria-live="polite" className="flex min-h-32 items-center justify-center px-4 text-sm text-muted-foreground">Loading…</div>;
}