import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { benefitsOptions } from "@/lib/member-feedback";
import { Crown, Gem, Shield, Sparkles } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { MEMBERSHIP_BILLING_INTERVAL, membershipTiers } from "@/lib/membership-tiers";
import emblem from "@/assets/trs-emblem.png.asset.json";

export const Route = createFileRoute("/_authenticated/membership")({
  head: () => ({ meta: [
    { title: "Membership Tiers — The Reference Standard" },
    { name: "description", content: "The Disciple, The Privileged, The Honored, and The Exalted: membership tiers inside The Reference Vault." },
    { property: "og:title", content: "TRS Membership Tiers" },
    { property: "og:description", content: "Membership tiers for The Reference Standard's private community." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(benefitsOptions),
  component: MembershipPage,
});

const tierIcons = { disciple: Shield, privileged: Sparkles, honored: Gem, exalted: Crown };

function MembershipPage() {
  const { data: benefits } = useSuspenseQuery(benefitsOptions);
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-20">
      <header className="relative border-b border-border pb-10 pr-16 sm:pr-32">
        <p className="font-mono text-xs uppercase tracking-widest text-primary">The Reference Vault</p>
        <h1 className="mt-4 break-words font-display text-4xl font-semibold sm:text-5xl">Membership</h1>
        <p className="mt-4 text-sm text-muted-foreground">The Reference Standard</p>
        <img src={emblem.url} alt="" className="absolute right-0 top-4 h-14 w-16 object-contain sm:h-24 sm:w-28" />
      </header>
      <p className="mt-6 text-sm leading-6 text-muted-foreground">Paid memberships are not live. Proposed benefits may change as the community and staff share feedback.</p>

      <section aria-label="Membership tiers" className="grid gap-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {membershipTiers.map((tier, index) => {
          const Icon = tierIcons[tier.id];
          const isFree = tier.priceCents === 0;
          return <article key={tier.id} className={`flex min-w-0 flex-col border bg-card p-6 ${tier.id === "exalted" ? "border-primary" : "border-border"}`}>
            <div className="flex h-10 items-center justify-between">
              <Icon aria-hidden className={`h-7 w-7 ${isFree ? "text-muted-foreground" : "text-primary"}`} />
              <span aria-hidden className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
            </div>
            <p className="mt-8 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{tier.rank}</p>
            <h2 className="mt-3 break-words text-2xl font-semibold">{tier.name}</h2>
            <div className="mt-8 min-h-14 border-t border-border pt-5">
              <p className="text-3xl font-semibold">{isFree ? "Free" : <>{`$${tier.priceCents / 100}`}<span className="ml-2 text-xs font-normal text-muted-foreground">/ {MEMBERSHIP_BILLING_INTERVAL}</span></>}</p>
            </div>
            {benefits.find(row => row.tier === tier.id)?.benefits.length ? <ul className="mt-6 space-y-3 text-sm leading-6">{benefits.find(row => row.tier === tier.id)?.benefits.map((benefit, i) => <li key={i} className="break-words border-l-2 border-primary/40 pl-3">{benefit}</li>)}</ul> : <p className="mt-6 text-xs leading-6 text-muted-foreground">{isFree ? "No membership fee." : "Benefits to be announced."}</p>}
            {!isFree && <p className="mt-8 border-t border-border pt-4 font-mono text-[10px] uppercase tracking-widest text-primary">Not yet available</p>}
          </article>;
        })}
      </section>
      <section className="border border-primary/40 bg-card p-6"><p className="font-mono text-xs uppercase tracking-widest text-primary">Founding-member reward</p><h2 className="mt-3 font-display text-2xl">50 hours. Permanent Privileged.</h2><p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">Members who record 50 hours on the website during the shared three-month founding window receive The Privileged without a membership payment. The window begins on the first public member launch date; it is not active until that date is announced.</p></section>
    </main>
  </AccountFrame>;
}