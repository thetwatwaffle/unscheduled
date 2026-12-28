import { createFileRoute } from "@tanstack/react-router";
import { TournamentPage } from "@/components/games/waffle-dash/tournament/TournamentPage";
import { myAccountOptions } from "@/lib/account-queries";
import { waffleDashTournamentsOptions } from "@/lib/waffle-dash-tournaments";

const TITLE = "Waffle Dash Tournaments — TRS Games";
const DESCRIPTION = "Members-only Waffle Dash tournaments: three races each, watched live, fastest time wins.";

export const Route = createFileRoute("/_authenticated/games/waffle-dash-tournament")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = search["id"];
    return typeof id === "string" && id.length > 0 && id.length <= 64 ? { id } : {};
  },
  loader: async ({ context }) => {
    await Promise.all([context.queryClient.ensureQueryData(myAccountOptions), context.queryClient.ensureQueryData(waffleDashTournamentsOptions)]);
  },
  errorComponent: () => <p className="p-6">Tournaments could not load. Please refresh.</p>,
  notFoundComponent: () => <p className="p-6">Tournament not found.</p>,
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
  component: TournamentRoute,
});

function TournamentRoute() {
  const { id } = Route.useSearch();
  return <TournamentPage id={id} />;
}
