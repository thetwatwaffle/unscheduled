import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";

const INVITE = "https://discord.gg/your-invite";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Reference Standard — Harm Reduction & Sobriety Community" },
      {
        name: "description",
        content:
          "TRS is an independent community for harm reduction, sobriety, personal accountability, and mutual support. No judgment, no pressure — just people showing up for each other.",
      },
      { property: "og:title", content: "The Reference Standard" },
      {
        property: "og:description",
        content:
          "Harm reduction. Sobriety. Personal accountability. Mutual support. An independent community building something stronger together.",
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
    t: "Harm reduction",
    d: "Practical steps, meeting you where you are. No lecture, no shame, no ultimatum you didn't ask for.",
  },
  {
    n: "02",
    t: "Personal accountability",
    d: "Nobody here is here to manage your life for you. We hold the standard; you carry your own work.",
  },
  {
    n: "03",
    t: "Mutual support",
    d: "Peers, not professionals. Someone is awake, someone answers, and showing up counts as progress.",
  },
  {
    n: "04",
    t: "A stronger community",
    d: "Recovery that stops at one person is fragile. We're building something that holds more than one of us.",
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
            An independent community for harm reduction, sobriety, personal accountability, and
            mutual support. No judgment, no pressure — just people showing up for each other and
            building something stronger together.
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

        <section className="mx-auto max-w-6xl px-6 py-24">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            What this is / what it isn't
          </p>
          <div className="mt-10 grid gap-12 md:grid-cols-2">
            <div>
              <h2 className="font-display text-3xl md:text-4xl">What this is</h2>
              <ul className="mt-6 space-y-4 text-sm text-muted-foreground md:text-base">
                <li>Peer support from people actually doing the work.</li>
                <li>Harm reduction and sobriety, both taken seriously.</li>
                <li>Accountability without performance or pity.</li>
                <li>24/7 rooms, because hard hours don't keep office hours.</li>
              </ul>
            </div>
            <div>
              <h2 className="font-display text-3xl md:text-4xl">What it isn't</h2>
              <ul className="mt-6 space-y-4 text-sm text-muted-foreground md:text-base">
                <li>Medical advice, diagnosis, or treatment.</li>
                <li>A substitute for professional care when you need it.</li>
                <li>A place to push your plan on someone else.</li>
                <li>A leaderboard for clean days.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-24">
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