import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import emblem from "@/assets/trs-emblem.png.asset.json";
import raw from "@/content/event-prize-policy.md?raw";

export const Route = createFileRoute("/policies/event-prize")({
  head: () => ({ meta: [
    { title: "Event & Prize Policy — The Reference Standard" },
    { name: "description", content: "How TRS runs events, giveaways and prize drawings, including artwork purchases and the free entry method." },
    { property: "og:title", content: "TRS — Event & Prize Policy" },
  ] }),
  component: EventPrizePage,
});

type Block = { kind: "h2" | "h3" | "p"; text: string } | { kind: "ul"; items: string[] };

function parse(md: string): Block[] {
  const body = md.split("Curating the finest.")[1]?.split("\n---")[0] ?? md;
  const out: Block[] = [];
  for (const line of body.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith("- ")) {
      const last = out.at(-1);
      if (last && last.kind === "ul") last.items.push(line.slice(2));
      else out.push({ kind: "ul", items: [line.slice(2)] });
    } else if (/^\d+\.\s/.test(line)) out.push({ kind: "h2", text: line });
    else if (!/[.:?]$/.test(line) && line.split(" ").length <= 5) out.push({ kind: "h3", text: line });
    else out.push({ kind: "p", text: line });
  }
  return out;
}

const blocks = parse(raw);

function Bullet({ text }: { text: string }) {
  const i = text.indexOf(": ");
  if (i > 0 && i < 40) return <li><strong className="text-foreground">{text.slice(0, i)}:</strong> {text.slice(i + 2)}</li>;
  return <li>{text}</li>;
}

function EventPrizePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <Link to="/" className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS</Link>
        <Link to="/policies" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" aria-hidden /> All policies</Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-14 md:px-6 md:py-20">
        <p className="font-mono text-xs uppercase text-primary">06 · Policies &amp; Governance</p>
        <h1 className="mt-4 font-display text-4xl font-semibold md:text-6xl">Event &amp; Prize Policy</h1>
        <p className="mt-4 font-mono text-xs uppercase text-muted-foreground">Effective December 1, 2026 · Curating the finest.</p>
        <article className="mt-10 space-y-4 leading-relaxed text-muted-foreground">
          {blocks.map((b, i) =>
            b.kind === "ul" ? (
              <ul key={i} className="list-disc space-y-2 pl-5">{b.items.map((t) => <Bullet key={t} text={t} />)}</ul>
            ) : b.kind === "h2" ? (
              <h2 key={i} className="border-t border-border pt-8 !mt-10 font-display text-2xl font-semibold text-foreground">{b.text}</h2>
            ) : b.kind === "h3" ? (
              <h3 key={i} className="!mt-6 font-mono text-xs uppercase text-primary">{b.text}</h3>
            ) : (
              <p key={i}>{b.text}</p>
            ),
          )}
        </article>
        <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">This policy establishes the community standards governing TRS events and prize activities. Individual events may publish additional rules and participation details.</p>
      </main>
    </div>
  );
}
