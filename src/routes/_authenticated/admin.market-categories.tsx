import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { CategoryManager } from "@/components/market/category-manager";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { categoriesOptions } from "@/lib/market-queries";

export const Route = createFileRoute("/_authenticated/admin/market-categories")({
  head: () => ({ meta: [
    { title: "Market Categories — The Reference Standard" },
    { name: "description", content: "Private TRS administration for marketplace categories and subcategories." },
    { property: "og:title", content: "TRS Market Category Administration" },
    { property: "og:description", content: "Administrator-only marketplace category and subcategory management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    await context.queryClient.ensureQueryData(categoriesOptions);
  },
  component: MarketCategoriesPage,
});

function MarketCategoriesPage() {
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
      <Button asChild variant="ghost" size="sm" className="-ml-3"><Link to="/vault"><ArrowLeft /> Back to the Vault</Link></Button>
      <p className="mt-8 font-mono text-xs uppercase text-primary">Administration</p>
      <CategoryManager />
    </main>
  </AccountFrame>;
}
