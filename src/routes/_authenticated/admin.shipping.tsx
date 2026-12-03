import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { myAccountOptions } from "@/lib/account-queries";
import { shippingReviewOptions } from "@/lib/market-order-queries";
import { formatUsd } from "@/lib/market-math";
import { formatTestXmr } from "@/lib/monero-testnet";

export const Route = createFileRoute("/_authenticated/admin/shipping")({
  head: () => ({ meta: [
    { title: "Shipping Review — TRS Staff" }, { name: "description", content: "Private admin and moderator review of vendor shipping evidence." },
    { property: "og:title", content: "TRS Shipping Review" }, { property: "og:description", content: "Staff-only shipping evidence review." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin && account.level !== "moderator") throw redirect({ to: "/vault" });
    await context.queryClient.ensureQueryData(shippingReviewOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-5xl px-5 py-16">Shipping reviews could not be loaded. Please refresh.</p></AccountFrame>,
  component: ShippingReviewPage,
});

function ShippingReviewPage() {
  const { data: reviews } = useSuspenseQuery(shippingReviewOptions);
  return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">Admin / Mod · Shipping verification</p>
    <h1 className="mt-3 font-display text-4xl font-semibold">Shipping review</h1>
    <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground">Approve valid evidence to move the order into escrow and start the five-day finalization countdown. Rejection lets the vendor submit new evidence.</p>
    {!reviews.length ? <p className="mt-10 text-muted-foreground">No shipping evidence is awaiting review.</p> : <div className="mt-8 space-y-5">{reviews.map((review) => <article key={review.order_id} className="border border-border p-5">
      <div className="flex flex-wrap justify-between gap-3"><div><p className="break-all font-mono text-xs text-muted-foreground">{review.order_id}</p><h2 className="mt-2 font-display text-2xl">{review.order.vendors?.name ?? "Unknown vendor"}</h2><p className="mt-1 text-sm text-muted-foreground">Buyer: @{review.order.buyer_username}</p></div><p className="font-mono">{formatUsd(review.order.total_cents)}{review.order.xmr_atomic && <span className="block text-primary">{formatTestXmr(review.order.xmr_atomic)} test XMR</span>}</p></div>
      <p className="mt-4 text-xs text-muted-foreground">Submitted {new Date(review.submitted_at).toLocaleString()}{review.late_submission ? " · after the 72-hour target" : ""}</p>
      <p className="mt-4 whitespace-pre-wrap break-words border-t border-border pt-4 text-sm leading-6">{review.evidence_text}</p>
      {review.evidence_path && (review.evidenceUrl ? <a href={review.evidenceUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-primary">Open private evidence <ExternalLink className="size-4" /></a> : <p className="mt-3 text-sm text-destructive">Evidence file unavailable; refresh to retry.</p>)}
      <Link to="/orders/$orderId" params={{ orderId: review.order_id }} className="mt-4 inline-flex min-h-11 items-center text-sm text-primary">Review order & decide</Link>
    </article>)}</div>}
  </main></AccountFrame>;
}
