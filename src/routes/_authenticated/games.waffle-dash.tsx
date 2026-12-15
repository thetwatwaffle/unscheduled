import { createFileRoute } from "@tanstack/react-router";
import { WaffleDashPage } from "@/components/games/waffle-dash/WaffleDashPage";
import { myAccountOptions } from "@/lib/account-queries";

const TITLE = "Waffle Dash — TRS Games";
const DESCRIPTION = "A members-only arcade race for 1 to 12 players around the breakfast table.";

export const Route = createFileRoute("/_authenticated/games/waffle-dash")({
  loader: ({ context }) => context.queryClient.ensureQueryData(myAccountOptions),
  errorComponent: () => <p className="p-6">Waffle Dash could not load your account. Please refresh.</p>,
  notFoundComponent: () => <p className="p-6">Game not found.</p>,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800;900&display=swap" }],
  }),
  component: WaffleDashPage,
});
