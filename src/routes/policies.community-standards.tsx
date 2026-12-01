import { createFileRoute } from "@tanstack/react-router";
import { PolicyDocument } from "@/components/policy/PolicyDocument";
import raw from "@/content/community-standards.md?raw";

export const Route = createFileRoute("/policies/community-standards")({
  head: () => ({ meta: [
    { title: "Community Standards & Member Conduct — The Reference Standard" },
    { name: "description", content: "What TRS expects from members: respect, responsible information sharing, privacy, harm reduction, moderation and appeals." },
    { property: "og:title", content: "TRS — Community Standards & Member Conduct" },
    { property: 'og:description', content: 'Member conduct, responsible information sharing, moderation and appeals at TRS.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: () => (
    <PolicyDocument number="04" title="Community Standards & Member Conduct" raw={raw}
      closing="Our community is defined not only by the information we share, but by the standards we uphold and the responsibility we show toward one another." />
  ),
});
