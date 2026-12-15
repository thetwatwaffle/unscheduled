import { createFileRoute } from "@tanstack/react-router";
import { WaffleDashPage } from "@/components/games/waffle-dash/WaffleDashPage";

const TITLE = "Waffle Dash — TRS Games";
const DESCRIPTION = "A members-only pass-and-play arcade race for 2 to 12 players around the breakfast table.";

export const Route = createFileRoute("/_authenticated/games/waffle-dash")({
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
