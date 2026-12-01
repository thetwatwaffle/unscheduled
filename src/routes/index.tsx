import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";

const INVITE = "https://discord.gg/your-invite";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Reference Standard — Safer Information & Community Support" },
      {
        name: "description",
        content:
          "Safe, verified information and community resources to help you avoid scammers, bad actors, and dangerous or fake products. Independent harm reduction and mutual support from TRS.",
      },
      { property: "og:title", content: "The Reference Standard" },
      {
        property: "og:description",
        content:
          "Safer information. Informed decisions. Community guides and mutual support to help protect people from scams and dangerous or fake products.",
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
    t: "Verified information",
    d: "Information and resources to help you spot scammers, bad actors, and dangerous or fake products.",
  },
  {
    n: "02",
    t: "Community guides",
    d: "Resources to help you navigate an underground world and make more informed decisions.",
  },
  {
    n: "03",
    t: "Mutual support",
    d: "Members and staff who answer questions, share knowledge, and help you find your footing.",
  },
  {
    n: "04",
    t: "A stronger community",
    d: "An ever-growing collection of resources, strengthened by the people who contribute to it.",
  },
];

const rules = [
  "No judgment in the room.",
  "What's shared here stays here.",
  "You own your work. We'll hold the line with you.",
  "Showing up beats being perfect.",
];

function JoinButton({ className = "" }: { className?: string }) {
  return (
    <Button asChild size="lg" className={`h-12 rounded-sm px-6 font-mono text-xs uppercase ${className}`}>
    <a
      href={INVITE}
      target="_blank"
      rel="noreferrer"
    >
      Join the Discord <ArrowUpRight aria-hidden />
    </a>
    </Button>
  );
}

function Index() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <span className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS / Independent community</span>
        <Button asChild variant="outline" size="sm" className="rounded-sm">
        <a
          href={INVITE}
          target="_blank"
          rel="noreferrer"
        >
          Join
        </a>
        </Button>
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
            Safe, verified information. Resources to help you avoid scams and dangerous or fake
            products. An independent community built on harm reduction and mutual support.
          </p>
          <div className="mt-5 flex flex-col items-center gap-3 md:mt-7 md:gap-4">
            <JoinButton />
            <span className="font-mono text-[10px] uppercase text-muted-foreground md:text-xs">
              Free · Independent · Open to all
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
            This server has one main mission.
          </h2>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-foreground md:text-xl">
            Give people safe, verified information and resources to help prevent becoming a victim
            to scammers, bad actors, and being exposed to bad, dangerous, or bunk products.
          </p>
          <div className="mt-10 grid gap-8 border-t border-border pt-8 text-base leading-relaxed text-muted-foreground md:grid-cols-2 md:gap-12">
            <p>
              Finding <em className="text-foreground">quality</em> products from <strong className="font-medium text-foreground">legitimate sources</strong> shouldn’t
              be difficult. You shouldn’t have to worry that the products you are buying are dangerous
              or fake. That’s unacceptable.
            </p>
            <p>
              We have guides to help you navigate this underground world. We have members and staff
              who will answer any questions you may have.
            </p>
          </div>
          <p className="mt-8 max-w-3xl text-base leading-relaxed text-muted-foreground">
            We hope you are able to join us and help contribute to our ever-growing collection of resources.
          </p>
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
            <JoinButton />
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-6 py-10 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} The Reference Standard</span>
          <span>Independent community · Peer support, not medical care</span>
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