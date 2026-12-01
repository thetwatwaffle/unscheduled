import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import emblem from "@/assets/trs-emblem.png.asset.json";

type Block = { kind: "h2" | "h3" | "p"; text: string } | { kind: "ul"; items: string[] };

// Body runs from the "1. " heading to the closing "---" divider.
function parse(md: string): Block[] {
  const start = md.search(/^1\.\s/m);
  const body = (start >= 0 ? md.slice(start) : md).split(/\n---/)[0] ?? md;
  const out: Block[] = [];
  for (const line of body.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith("- ")) {
      const last = out.at(-1);
      if (last && last.kind === "ul") last.items.push(line.slice(2));
      else out.push({ kind: "ul", items: [line.slice(2)] });
    } else if (/^\d+\.\s/.test(line)) out.push({ kind: "h2", text: line });
    else if (!line.includes("@") && !/[.:?]$/.test(line) && (line.split(" ").length <= 5 || /^Level \d/.test(line))) out.push({ kind: "h3", text: line });
    else out.push({ kind: "p", text: line });
  }
  return out;
}

function Bullet({ text }: { text: string }) {
  const i = text.indexOf(": ");
  if (i > 0 && i < 40) return <li><strong className="text-foreground">{text.slice(0, i)}:</strong> {text.slice(i + 2)}</li>;
  return <li>{text}</li>;
}

function Para({ text }: { text: string }) {
  if (/^\S+@\S+\.\S+$/.test(text)) return <p><a href={`mailto:${text}`} className="text-primary underline underline-offset-4">{text}</a></p>;
  return <p>{text}</p>;
}

export function PolicyDocument({ number, title, raw, closing }: { number: string; title: string; raw: string; closing: string }) {
  const blocks = parse(raw);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <Link to="/" className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS</Link>
        <Link to="/policies" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3" aria-hidden /> All policies</Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-14 md:px-6 md:py-20">
        <p className="font-mono text-xs uppercase text-primary">{number} · Policies &amp; Governance</p>
        <h1 className="mt-4 font-display text-4xl font-semibold md:text-6xl">{title}</h1>
        <p className="mt-4 font-mono text-xs uppercase text-muted-foreground">Effective December 1, 2026 · Curating the finest.</p>
        <article className="mt-10 space-y-4 leading-relaxed text-muted-foreground">
          {blocks.map((b, i) =>
            b.kind === "ul" ? (
              <ul key={i} className="list-disc space-y-2 pl-5">{b.items.map((t) => <Bullet key={t} text={t} />)}</ul>
            ) : b.kind === "h2" ? (
              <h2 key={i} className="!mt-10 border-t border-border pt-8 font-display text-2xl font-semibold text-foreground">{b.text}</h2>
            ) : b.kind === "h3" ? (
              <h3 key={i} className="!mt-6 font-mono text-xs uppercase text-primary">{b.text}</h3>
            ) : (
              <Para key={i} text={b.text} />
            ),
          )}
        </article>
        <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">{closing}</p>
      </main>
    </div>
  );
}
