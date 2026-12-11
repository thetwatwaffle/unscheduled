import type { CodeSplittingOptions } from "@tanstack/router-plugin";

export function isMemberRoute(routeId: string) {
  return routeId === "/_authenticated" || routeId.startsWith("/_authenticated/");
}

// Keep public route components eager; let TanStack manage member-route imports.
export const splitRoute: NonNullable<CodeSplittingOptions["splitBehavior"]> = ({ routeId }) =>
  isMemberRoute(routeId)
    ? [["component"], ["pendingComponent"], ["errorComponent"], ["notFoundComponent"]]
    : [];