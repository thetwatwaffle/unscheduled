import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Reference Standard — Safer Information & Community Support" },
      {
        name: "description",
        content:
          "TRS promotes harm reduction, sobriety, personal accountability, mutual support, and access to useful information and resources in a welcoming community.",
      },
      { property: "og:title", content: "The Reference Standard" },
      {
        property: "og:description",
        content:
          "A welcoming place to ask questions, share experiences, and find resources. Encouraging informed decisions, reducing risks, and checking information against reliable sources.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const pillars = [
  {
    n: "01",
    t: "Harm reduction & sobriety",
    d: "Encouraging informed decisions and reducing the risks people may encounter.",
  },
  {
    n: "02",
    t: "Useful information",
    d: "A place to learn and find resources, approaching information thoughtfully and checking reliable sources.",
  },
  {
    n: "03",
    t: "Mutual support",
    d: "Ask questions, share experiences, and look out for one another without being made to feel unwelcome.",
  },
  {
    n: "04",
    t: "Personal accountability",
    d: "Taking responsibility for our decisions while building a stronger community together.",
  },
];

const rules = [
  "No judgment in the room.",
  "What's shared here stays here.",
  "You own your work. We'll hold the line with you.",
  "Showing up beats being perfect.",
];

function ApplyButton({ className = "" }: { className?: string }) {
  return (
    <Button asChild size="lg" className={`h-12 rounded-sm px-6 font-mono text-xs uppercase ${className}`}>
    <Link to="/apply">Apply <ArrowUpRight aria-hidden /></Link>
    </Button>
  );
}

function Index() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <span className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS / Independent community</span>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="rounded-sm">
            <Link to="/contact">Contact</Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-sm">
            <Link to="/apply">Apply</Link>
          </Button>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pb-8 pt-3 text-center md:px-6 md:pb-16 md:pt-6">
          <img src={emblem.url} alt="TRS — The Reference Standard, silver lettering with a purple laboratory emblem" className="mx-auto h-24 w-full object-contain md:h-72" fetchPriority="high" />
          <p className="mt-3 font-mono text-[10px] uppercase text-muted-foreground md:text-xs">
            Curating the finest, <span className="text-primary">The Reference Standard</span>
          </p>
          <h1 className="mt-4 font-display text-[32px] font-semibold leading-tight md:text-6xl">
            The Reference Standard
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-xs leading-5 text-muted-foreground md:mt-5 md:text-lg md:leading-relaxed">
            An independent community promoting harm reduction, sobriety, personal accountability,
            mutual support, and access to useful information and resources.
          </p>
          <div className="mt-5 flex flex-col items-center gap-3 md:mt-7 md:gap-4">
            <ApplyButton />
            <span className="font-mono text-[10px] uppercase text-muted-foreground md:text-xs">
              Free · Independent · Application required
            </span>
          </div>
        </section>

        <section className="border-y border-border">
          <div className="mx-auto grid max-w-6xl md:grid-cols-4">
            {pillars.map((p) => (
              <div
                key={p.n}
                className="border-b border-border p-8 md:border-b-0 md:border-r last:border-r-0"
              >
                <div className="font-mono text-xs text-primary">{p.n}</div>
                <h2 className="mt-6 font-display text-3xl">{p.t}</h2>
                <p className="mt-3 text-sm text-muted-foreground">{p.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="mission-heading" className="mx-auto max-w-6xl px-6 py-16 md:py-24">
          <p className="font-mono text-xs uppercase text-primary">
            Our mission
          </p>
          <h2 id="mission-heading" className="mt-5 max-w-3xl font-display text-3xl font-semibold leading-tight md:text-5xl">
            Informed decisions. Mutual support.
          </h2>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-foreground md:text-xl">
            TRS exists to promote harm reduction, sobriety, personal accountability, mutual support,
            and access to useful information and resources.
          </p>
          <div className="mt-10 grid gap-8 border-t border-border pt-8 text-base leading-relaxed text-muted-foreground md:grid-cols-2 md:gap-12">
            <p>
              We want members to have a place where they can ask questions, learn, share experiences,
              find resources, and look out for one another without being made to feel unwelcome.
            </p>
            <p>
              Our goal is to encourage <em className="text-foreground">informed decisions</em> and <em className="text-foreground">reduce the risks people may encounter</em>.
              Information shared here should be approached thoughtfully and checked against reliable sources.
            </p>
          </div>
          <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
            Community information is not a guarantee of product safety or a substitute for professional medical care.
          </p>
        </section>

        <section aria-labelledby="members-heading" className="border-y border-border bg-secondary">
          <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
            <p className="font-mono text-xs uppercase text-primary">From the community</p>
            <h2 id="members-heading" className="mt-5 font-display text-3xl font-semibold md:text-4xl">In our members’ words.</h2>
            <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-16">
              <figure>
                <blockquote className="text-lg leading-relaxed text-foreground">
                  “I know I’ve said this before but this server and its back ups are going to be invaluable in the days to come. Cant thank you guys enough fr 🙏”
                </blockquote>
                <figcaption className="mt-5 font-mono text-xs text-muted-foreground">— Member</figcaption>
              </figure>
              <figure>
                <blockquote className="text-lg leading-relaxed text-foreground">
                  “Absolutely incredible how you set this place up man! Thanks for taking time and stepping up to make this a place people finally feel safe at.”
                </blockquote>
                <figcaption className="mt-5 font-mono text-xs text-muted-foreground">— Member</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16 md:py-24">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            House rules
          </p>
          <ol className="mt-8 space-y-6 font-display text-3xl md:text-5xl">
            {rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        </section>

        <section className="bg-secondary">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-20 md:flex-row md:items-center md:justify-between">
            <h2 className="font-display text-4xl md:text-6xl">
              Set your own standard.
            </h2>
            <ApplyButton />
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-6 py-10 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} The Reference Standard</span>
          <span>Independent community · Peer support, not medical care</span>
          <Link to="/contact" className="hover:text-foreground">
            Contact
          </Link>
          <Link to="/terms" className="hover:text-foreground">Terms &amp; Membership Agreement</Link>
          <Link to="/policies" className="hover:text-foreground">Policies &amp; Governance</Link>
        </div>
        <div className="mt-6 border-t border-border pt-6 normal-case tracking-normal">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            Curating the finest, <span className="text-primary">The Reference Standard</span>
          </p>
          <p className="mt-4">
            In crisis? Call or text 988 (Suicide &amp; Crisis Lifeline, US) or SAMHSA's National
            Helpline at 1-800-662-4357.
          </p>
        </div>
      </footer>
    </div>
  );
}