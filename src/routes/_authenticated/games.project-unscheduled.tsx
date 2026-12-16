import { createFileRoute } from "@tanstack/react-router";
import { ProjectUnscheduledPage } from "@/components/games/project-unscheduled/ProjectUnscheduledPage";

const TITLE = "PROJECT: UNSCHEDULED — TRS Games";
const DESCRIPTION = "A members-only top-down roguelike shooter: Federal Forces vs. The Waffle Resistance.";

export const Route = createFileRoute("/_authenticated/games/project-unscheduled")({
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
  component: ProjectUnscheduledPage,
});
