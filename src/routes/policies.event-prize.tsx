import { createFileRoute } from "@tanstack/react-router";
import { PolicyDocument } from "@/components/policy/PolicyDocument";
import raw from "@/content/event-prize-policy.md?raw";

export const Route = createFileRoute("/policies/event-prize")({
  head: () => ({ meta: [
    { title: "Event & Prize Policy — The Reference Standard" },
    { name: "description", content: "How TRS runs events, giveaways and prize drawings, including artwork purchases and the free entry method." },
    { property: "og:title", content: "TRS — Event & Prize Policy" },
    { property: 'og:description', content: 'TRS events, prize drawings, artwork purchases and free entry.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: () => (
    <PolicyDocument number="06" title="Event & Prize Policy" raw={raw}
      closing="This policy establishes the community standards governing TRS events and prize activities. Individual events may publish additional rules and participation details." />
  ),
});
