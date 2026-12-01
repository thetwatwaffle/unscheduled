import { createFileRoute } from "@tanstack/react-router";

const INVITE = "https://discord.gg/your-invite";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "The Reference Standard — Discord Community" },
      { name: "description", content: "A Discord community for makers who hold their craft to a higher bar. Share work, get honest feedback, raise the standard." },
      { property: "og:title", content: "The Reference Standard" },
      { property: "og:description", content: "A Discord community for makers who hold their craft to a higher bar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const pillars = [
  { n: "01", t: "Honest critique", d: "Feedback that's specific, kind and useful. No empty praise, no pile-ons." },
  { n: "02", t: "Shared references", d: "A living library of the work we measure ourselves against, curated by members." },
  { n: "03", t: "Weekly briefs", d: "Small prompts every Monday. Ship something, post it, see how others solved it." },
  { n: "04", t: "Craft over clout", d: "No follower counts, no self-promo channels. Just the work and the people making it." },
];

function JoinButton({ className = "" }: { className?: string }) {
  return (
    <a href={INVITE} target="_blank" rel="noreferrer"
      className={`inline-flex items-center gap-3 bg-primary px-7 py-4 font-mono text-sm uppercase tracking-widest text-primary-foreground transition-transform hover:-translate-y-0.5 ${className}`}>
      Join the Discord <span aria-hidden>→</span>
    </a>
  );
}

function Index() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6 font-mono text-xs uppercase tracking-widest">
        <span>TRS / Ref. 001</span>
        <a href={INVITE} target="_blank" rel="noreferrer" className="border border-border px-4 py-2 hover:bg-secondary">Join</a>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-24 pt-16 md:pt-28">
          <div className="mb-10 flex h-3 w-full max-w-md overflow-hidden" aria-hidden>
            {["bg-chart-1","bg-chart-2","bg-chart-3","bg-chart-4","bg-chart-5","bg-foreground","bg-muted-foreground"].map((c) => (
              <div key={c} className={`flex-1 ${c}`} />
            ))}
          </div>
          <h1 className="font-display text-6xl leading-[0.9] tracking-tight md:text-9xl">
            The Reference<br /><em className="text-primary">Standard.</em>
          </h1>
          <p className="mt-8 max-w-xl text-lg text-muted-foreground md:text-xl">
            A Discord community for makers who hold their craft to a higher bar. Share your work, study the best, and get feedback worth listening to.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-6">
            <JoinButton />
            <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Free · Open to all levels</span>
          </div>
        </section>

        <section className="border-y border-border">
          <div className="mx-auto grid max-w-6xl md:grid-cols-4">
            {pillars.map((p) => (
              <div key={p.n} className="border-b border-border p-8 md:border-b-0 md:border-r last:border-r-0">
                <div className="font-mono text-xs text-primary">{p.n}</div>
                <h2 className="mt-6 font-display text-3xl">{p.t}</h2>
                <p className="mt-3 text-sm text-muted-foreground">{p.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-24">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">House rules</p>
          <ol className="mt-8 space-y-6 font-display text-3xl md:text-5xl">
            <li>Post the work, not the excuse.</li>
            <li>Critique the piece, never the person.</li>
            <li>Leave every thread better than you found it.</li>
          </ol>
        </section>

        <section className="bg-secondary">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-20 md:flex-row md:items-center md:justify-between">
            <h2 className="font-display text-4xl md:text-6xl">Set your own standard.</h2>
            <JoinButton />
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-6 py-8 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        © {new Date().getFullYear()} The Reference Standard
      </footer>
    </div>
  );
}
