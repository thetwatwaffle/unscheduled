import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { BadgeImage } from "@/components/member-badges";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { badgesOptions, memberBadgesOptions, myBadgeProgressOptions, type Badge } from "@/lib/badge-queries";
import { badgeRequirement, badgesStillToEarn, isPlaceRule, MAX_SHOWN_BADGES, toggleShownBadge } from "@/lib/badges";

export const Route = createFileRoute("/_authenticated/badges")({
  head: () => ({ meta: [
    { title: "Badges — The Reference Standard" }, { name: "description", content: "Your TRS achievements and the badges shown beside your name." },
    { property: "og:title", content: "TRS Badges" }, { property: "og:description", content: "Your TRS achievements and the badges shown beside your name." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    // Milestones reached since the last visit are handed over before the page reads them.
    await supabase.rpc("refresh_my_badges");
    await Promise.all([
      context.queryClient.ensureQueryData(badgesOptions),
      context.queryClient.fetchQuery(memberBadgesOptions(account.id)),
      context.queryClient.fetchQuery(myBadgeProgressOptions),
    ]);
  },
  errorComponent: (_props: ErrorComponentProps) => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-2xl px-5 py-16">Your badges could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-2xl px-5 py-16">That page was not found.</p></AccountFrame>,
  component: BadgesPage,
});

function BadgesPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: badges } = useSuspenseQuery(badgesOptions);
  const { data: held } = useSuspenseQuery(memberBadgesOptions(account.id));
  const { data: progress } = useSuspenseQuery(myBadgeProgressOptions);
  const client = useQueryClient();
  const byId = new Map(badges.map((badge) => [badge.id, badge]));
  const saved = held.filter((row) => row.shown_position !== null).sort((a, b) => (a.shown_position ?? 0) - (b.shown_position ?? 0)).map((row) => row.badge_id);
  const [shown, setShown] = useState(saved);
  const [busy, setBusy] = useState(false);
  const earned = held.map((row) => byId.get(row.badge_id)).filter((badge): badge is Badge => Boolean(badge));
  const heldIds = new Set(held.map((row) => row.badge_id));
  const toEarn = badgesStillToEarn(badges, heldIds);

  async function tap(badgeId: string) {
    if (busy) return;
    const next = toggleShownBadge(shown, badgeId);
    if (next.refused) { toast.error(`You can show up to ${MAX_SHOWN_BADGES} badges. Tap one of the chosen badges to take it off first.`); return; }
    const before = shown;
    setShown(next.shown); setBusy(true);
    const { error } = await supabase.rpc("set_shown_badges", { _badges: next.shown });
    setBusy(false);
    if (error) { setShown(before); toast.error("Your badges could not be saved. Please try again."); return; }
    await client.invalidateQueries({ queryKey: ["badges"] });
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center border-b border-border py-3">
        <Button asChild variant="ghost" size="icon" className="size-11"><Link to="/profile" aria-label="Back to your profile"><ArrowLeft aria-hidden /></Link></Button>
        <h1 className="truncate text-center font-display text-xl font-bold">Badges</h1>
      </header>

      <section aria-labelledby="shown-heading" className="mt-6">
        <h2 id="shown-heading" className="text-sm font-bold tracking-wide uppercase">Beside your name</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">Tap up to {MAX_SHOWN_BADGES} of your badges. They show next to your name in group chat, voice chat, reviews, private messages and on your profile, in the order you tap them.</p>
        <p data-testid="badge-preview" className="mt-4 flex min-h-14 flex-wrap items-center gap-1 rounded-2xl bg-card px-4 py-3 text-lg font-semibold break-words">
          {account.profile.display_name}
          <span className="ml-1 inline-flex items-center gap-0.5">{shown.map((id) => { const badge = byId.get(id); return badge ? <BadgeImage key={id} badge={badge} /> : null; })}</span>
        </p>
      </section>

      <section aria-labelledby="earned-heading" className="mt-8">
        <h2 id="earned-heading" className="text-sm font-bold tracking-wide uppercase">Your badges - {shown.length} of {MAX_SHOWN_BADGES} shown</h2>
        {earned.length ? <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {earned.map((badge) => {
            const place = shown.indexOf(badge.id);
            return <li key={badge.id}>
              <button type="button" aria-pressed={place >= 0} disabled={busy} onClick={() => void tap(badge.id)}
                className={`relative flex h-full w-full flex-col items-center gap-2 rounded-2xl border-2 bg-card p-4 text-center transition-colors focus-visible:outline-2 focus-visible:outline-primary ${place >= 0 ? "border-primary" : "border-transparent hover:border-border"}`}>
                {place >= 0 ? <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground" aria-label={`Shown in place ${place + 1}`}>{place + 1}</span> : null}
                <BadgeImage badge={badge} className="size-14" />
                <span className="text-sm font-semibold break-words">{badge.name}</span>
                {badge.description ? <span className="text-xs text-muted-foreground break-words">{badge.description}</span> : null}
              </button>
            </li>;
          })}
        </ul> : <p className="mt-4 rounded-2xl bg-card p-6 text-sm text-muted-foreground">You have not earned a badge yet. The list below shows what to aim for.</p>}
      </section>

      <section aria-labelledby="to-earn-heading" className="mt-8">
        <h2 id="to-earn-heading" className="text-sm font-bold tracking-wide uppercase">Still to earn</h2>
        <p className="mt-2 text-sm text-muted-foreground">The next badge in line for each kind. Earn it and the one after appears here.</p>
        {toEarn.length ? <ul className="mt-4 overflow-hidden rounded-2xl bg-card">
          {toEarn.map((badge, i) => {
            const reached = badge.rule && !isPlaceRule(badge.rule) ? progress[badge.rule] ?? 0 : null;
            return <li key={badge.id} className={`grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-4 px-4 py-3 ${i ? "border-t border-border" : ""}`}>
              <BadgeImage badge={badge} className="size-12 opacity-40 grayscale" />
              <div className="min-w-0">
                <p className="font-semibold break-words">{badge.name}{badge.audience === "vendor" ? <span className="ml-2 rounded-full border border-border px-2 py-0.5 align-middle text-[0.6875rem] font-medium text-muted-foreground uppercase">Vendor</span> : null}</p>
                <p className="text-sm text-muted-foreground break-words">{badgeRequirement(badge.rule, badge.threshold, badge.detail)}</p>
                {reached !== null && badge.threshold !== null ? <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{Math.min(reached, badge.threshold).toLocaleString("en-US")} of {badge.threshold.toLocaleString("en-US")}</p> : null}
              </div>
            </li>;
          })}
        </ul> : <p className="mt-4 rounded-2xl bg-card p-6 text-sm text-muted-foreground">Nothing left to earn right now.</p>}
      </section>
    </main>
  </AccountFrame>;
}
