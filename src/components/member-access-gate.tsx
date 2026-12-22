import type { ReactNode } from "react";
import { Link, useLocation, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { myAccountOptions } from "@/lib/account-queries";
import { memberAccessOptions } from "@/lib/member-access-queries";
import { hasFeatureAccess, memberFeatureForPath, memberFeatures, membershipTier, type MemberFeature, type MembershipTierId } from "@/lib/membership-tiers";
import { Button } from "./ui/button";

export function MemberAccessGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // While moving between pages the address changes before the page on screen does, so both the page
  // being left and the page being opened are checked: a restricted page never shows for a moment on the way out.
  const shownPath = useRouterState({ select: (state) => state.resolvedLocation?.pathname });
  const features = [...new Set([memberFeatureForPath(pathname), shownPath ? memberFeatureForPath(shownPath) : null])].filter((item): item is MemberFeature => item !== null);
  const account = useQuery(myAccountOptions);
  const access = useQuery({ ...memberAccessOptions, enabled: features.length > 0 });
  const client = useQueryClient();
  if (features.length === 0) return children;
  // Operational access comes from the security role, not a paid tier lookup.
  if (account.data && account.data.level !== "member") return children;
  if (account.isPending || access.isPending) return <main className="mx-auto max-w-3xl px-5 py-20 text-sm text-muted-foreground">Checking membership access…</main>;
  if (account.isError || access.isError || !account.data || !access.data) return <main className="mx-auto max-w-3xl px-5 py-20">
    <h1 className="font-display text-3xl font-semibold">Access couldn't be checked.</h1>
    <p className="mt-3 text-sm text-muted-foreground">Your account and saved data are unchanged. Try the check again.</p>
    <Button variant="outline" className="mt-6" onClick={() => { void client.invalidateQueries({ queryKey: ["my-account"] }); void client.invalidateQueries({ queryKey: ["member-access"] }); }}><RefreshCw />Try again</Button>
  </main>;
  const level = account.data.level; const granted = access.data;
  const feature = features.find((item) => !hasFeatureAccess(level, granted.tier, granted.minimums[item] ?? "disciple", granted.overrides[item]));
  if (!feature) return children;
  const minimum = access.data.minimums[feature] ?? "disciple";
  const label = memberFeatures.find((item) => item.id === feature)?.label ?? "This area";
  return <main className="mx-auto max-w-3xl px-5 py-16 md:py-24">
    <LockKeyhole className="h-9 w-9 text-primary" aria-hidden />
    <p className="mt-6 font-mono text-xs uppercase tracking-widest text-primary">Membership access</p>
    <h1 className="mt-3 font-display text-4xl font-semibold">{label} is restricted.</h1>
    <p className="mt-5 leading-7 text-muted-foreground">Your membership is <strong className="text-foreground">{membershipTier(access.data.tier).name}</strong>. This area requires {membershipTier(minimum).name} or an individual access grant.</p>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">No payment or automatic upgrade is required by this notice. Contact staff if you believe your access is wrong.</p>
    <div className="mt-7 flex flex-wrap gap-3"><Button asChild><Link to="/membership">View membership</Link></Button><Button asChild variant="outline"><Link to="/support">Contact Us</Link></Button></div>
  </main>;
}

export function useMemberFeatureAccess() {
  const account = useQuery(myAccountOptions);
  const access = useQuery(memberAccessOptions);
  return (feature: keyof NonNullable<typeof access.data>["minimums"], fallback = true) => {
    if (!account.data || !access.data) return fallback;
    return hasFeatureAccess(
      account.data.level,
      access.data.tier,
      (access.data.minimums[feature] ?? "disciple") as MembershipTierId,
      access.data.overrides[feature],
    );
  };
}
