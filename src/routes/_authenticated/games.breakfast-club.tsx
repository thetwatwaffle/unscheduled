import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BreakfastClubPage } from "@/components/games/breakfast-club/BreakfastClubPage";
import { usePrivateGameFiles } from "@/components/games/use-private-game-files";
import { BREAKFAST_CLUB_FILES } from "@/games/breakfast-club/assetUrls";

const TITLE = "Breakfast Club — TRS Games";
const DESCRIPTION = "A members-only top-down breakfast shooter: pick a hero, clear the rooms and reach the cereal box.";

export const Route = createFileRoute("/_authenticated/games/breakfast-club")({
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
  }),
  component: BreakfastClubRoute,
});

function BreakfastClubRoute() {
  const navigate = useNavigate();
  const files = usePrivateGameFiles("breakfast-club/", BREAKFAST_CLUB_FILES);
  return <BreakfastClubPage files={files} onExit={() => void navigate({ to: "/games" })} />;
}
