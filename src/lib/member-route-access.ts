import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { myAccountOptions } from "./account-queries";
import { memberAccessOptions } from "./member-access-queries";
import { hasFeatureAccess, memberFeatureForPath } from "./membership-tiers";

/** Runs after the managed signed-in gate and before data loaders for sensitive member pages. */
export async function guardMemberFeatureAccess(queryClient: QueryClient, pathname: string) {
  const feature = memberFeatureForPath(pathname);
  if (!feature) return;
  const [account, access] = await Promise.all([
    queryClient.ensureQueryData(myAccountOptions),
    // ensureQueryData returns cached permissions even when stale. Recheck before
    // protected loaders so upgrades and downgrades from another session apply.
    queryClient.fetchQuery({ ...memberAccessOptions, staleTime: 0 }),
  ]);
  if (!hasFeatureAccess(account.level, access.tier, access.minimums[feature] ?? "disciple", access.overrides[feature])) {
    throw redirect({ to: "/access-denied", search: { feature } });
  }
}
