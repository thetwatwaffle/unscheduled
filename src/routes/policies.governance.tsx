import { createFileRoute } from "@tanstack/react-router";
import { PolicyDocument } from "@/components/policy/PolicyDocument";
import raw from "@/content/governance-statement.md?raw";

export const Route = createFileRoute("/policies/governance")({
  head: () => ({ meta: [
    { title: "Organizational Governance Statement — The Reference Standard" },
    { name: "description", content: "How The Reference Standard is led: the Founder, Administration, Moderators and Staff, delegation, decision-making and accountability." },
    { property: "og:title", content: "TRS — Organizational Governance Statement" },
    { property: 'og:description', content: 'Structure, authority, decision-making and accountability within The Reference Standard.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: () => (
    <PolicyDocument number="01" title="Organizational Governance Statement" raw={raw}
      closing="The Reference Standard is an independently operated, unincorporated community. This statement describes its internal organizational and administrative structure and does not represent the existence of a corporate board, registered nonprofit organization, or separate legal entity." />
  ),
});
