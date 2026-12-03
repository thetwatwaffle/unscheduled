import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { memberAccessOptions } from "@/lib/member-access-queries";
import { memberFeatures, membershipTier } from "@/lib/membership-tiers";

export const Route = createFileRoute("/_authenticated/access-denied")({
  validateSearch: (search: Record<string, unknown>) => {
    const feature = memberFeatures.find((item) => item.id === search["feature"])?.id;
    return feature ? { feature } : {};
  },
  head: () => ({ meta: [
    { title: "Membership Access Required — The Reference Standard" },
    { name: "description", content: "Membership access information for a restricted TRS member area." },
    { property: "og:title", content: "TRS Membership Access Required" }, { property: "og:description", content: "Membership access information for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: AccessDeniedPage,
});

function AccessDeniedPage() {
  const { feature } = Route.useSearch();
  const { data: access } = useSuspenseQuery(memberAccessOptions);
  const area = memberFeatures.find((item) => item.id === feature);
  const minimum = feature ? access.minimums[feature] ?? "disciple" : "disciple";
  return <AccountFrame signedIn><main className="mx-auto max-w-3xl px-5 py-16 md:py-24">
    <LockKeyhole className="h-9 w-9 text-primary" aria-hidden /><p className="mt-6 font-mono text-xs uppercase tracking-widest text-primary">Membership access</p>
    <h1 className="mt-3 font-display text-4xl font-semibold">{area?.label ?? "This area"} is restricted.</h1>
    <p className="mt-5 leading-7 text-muted-foreground">Your membership is <strong className="text-foreground">{membershipTier(access.tier).name}</strong>. This area requires {membershipTier(minimum).name} or an individual access grant.</p>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">No payment or automatic upgrade is required by this notice. Contact staff if you believe your access is wrong.</p>
    <div className="mt-7 flex flex-wrap gap-3"><Button asChild><Link to="/membership">View membership</Link></Button><Button asChild variant="outline"><Link to="/support">Contact Us</Link></Button></div>
  </main></AccountFrame>;
}
