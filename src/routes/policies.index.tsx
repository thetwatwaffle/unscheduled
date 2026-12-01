import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import emblem from "@/assets/trs-emblem.png.asset.json";

export const Route = createFileRoute("/policies/")({
  head: () => ({ meta: [
    { title: "Policies & Governance — The Reference Standard" },
    { name: "description", content: "The Reference Standard's governance statement, terms, privacy policy, community standards and other policies." },
    { property: "og:title", content: "TRS — Policies & Governance" },
    { property: "og:description", content: "Read the policies and governance documents of The Reference Standard." },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: PoliciesPage,
});

const docs: { n: string; title: string; desc: string; to?: "/terms" | "/policies/event-prize" | "/policies/governance" | "/policies/community-standards" }[] = [
  { n: "01", title: "Organizational Governance Statement", desc: "Structure, authority and decision-making", to: "/policies/governance" },
  { n: "02", title: "Website Terms of Service", desc: "Membership agreement and website use", to: "/terms" },
  { n: "03", title: "Privacy Policy", desc: "Information collection and privacy practices" },
  { n: "04", title: "Community Standards", desc: "Member conduct and expectations", to: "/policies/community-standards" },
  { n: "05", title: "Volunteer Policy", desc: "Volunteer responsibilities and expectations" },
  { n: "06", title: "Event & Prize Policy", desc: "Events, artwork purchases and free entry", to: "/policies/event-prize" },
  { n: "07", title: "Financial Policy", desc: "Financial administration and use of funds" },
];

function PoliciesPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <Link to="/" className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS</Link>
        <Link to="/" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" aria-hidden /> Home</Link>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-14 md:px-6 md:py-20">
        <p className="font-mono text-xs uppercase text-primary">The Reference Standard</p>
        <h1 className="mt-4 font-display text-4xl font-semibold md:text-6xl">Policies &amp; Governance</h1>
        <p className="mt-5 max-w-2xl text-muted-foreground">The documents that set out how TRS is run and what we expect from members, volunteers and visitors.</p>
        <ul className="mt-12 border-t border-border">
          {docs.map((d) => {
            const inner = (
              <>
                <span className="font-mono text-xs text-primary">{d.n}</span>
                <span className="min-w-0">
                  <span className="block font-display text-xl md:text-2xl">{d.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{d.desc}</span>
                </span>
                {d.to ? <ArrowUpRight className="size-5 shrink-0 text-primary" aria-hidden /> : <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">Coming soon</span>}
              </>
            );
            const cls = "grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-4 border-b border-border py-6";
            return (
              <li key={d.n}>
                {d.to ? <Link to={d.to} className={`${cls} hover:bg-secondary`}>{inner}</Link> : <div className={`${cls} opacity-70`}>{inner}</div>}
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
