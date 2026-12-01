import { createFileRoute } from "@tanstack/react-router";
import { PolicyDocument } from "@/components/policy/PolicyDocument";
import raw from "@/content/governance-statement.md?raw";

export const Route = createFileRoute("/policies/governance")({
  head: () => ({ meta: [
    { title: "Organizational Governance Statement — The Reference Standard" },
    { name: "description", content: "How The Reference Standard is led: the Founder, Administration, Moderators and Staff, delegation, decision-making and accountability." },
    { property: "og:title", content: "TRS — Organizational Governance Statement" },
  ] }),
  component: () => (
    <PolicyDocument number="01" title="Organizational Governance Statement" raw={raw}
      closing="The Reference Standard is an independently operated, unincorporated community. This statement describes its internal organizational and administrative structure and does not represent the existence of a corporate board, registered nonprofit organization, or separate legal entity." />
  ),
});
