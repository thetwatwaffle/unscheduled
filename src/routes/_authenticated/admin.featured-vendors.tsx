import { createFileRoute, redirect } from "@tanstack/react-router";
import { AccountFrame } from "@/components/account-frame";
import { FeaturedManager } from "@/components/market/featured-manager";
import { myAccountOptions } from "@/lib/account-queries";
import { vendorsOptions } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/admin/featured-vendors")({
  head: () => ({ meta: [
    { title: "Featured Vendors — The Reference Standard" },
    { name: "description", content: "Private administration of monthly featured TRS marketplace stores." },
    { property: "og:title", content: "TRS Featured Vendor Administration" },
    { property: "og:description", content: "Administrator-only monthly marketplace promotion management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    await context.queryClient.ensureQueryData(vendorsOptions);
  },
  component: FeaturedVendorsAdminPage,
});

function FeaturedVendorsAdminPage() {
  return <AccountFrame signedIn><main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-16">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Administration · Market visibility</p>
    <FeaturedManager />
  </main></AccountFrame>;
}
