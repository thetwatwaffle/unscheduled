import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";

const CONTACT_EMAIL = "Admin@trshub.info";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact The Reference Standard — Email the Admin Team" },
      {
        name: "description",
        content:
          "Reach The Reference Standard by email at Admin@trshub.info — for membership questions, corrections, safety concerns, and anything else about the community.",
      },
      { property: "og:title", content: "Contact The Reference Standard" },
      {
        property: "og:description",
        content:
          "Email the TRS admin team at Admin@trshub.info. One address, one team.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ContactPage,
});

const topics = [
  {
    t: "Membership",
    d: "Questions about applying, or what happened to an application you already sent.",
  },
  {
    t: "Corrections",
    d: "Tell us when information on the site or in the community looks wrong or out of date.",
  },
  {
    t: "Safety concerns",
    d: "Flag a product, source, or claim you think other members should be warned about.",
  },
  {
    t: "Anything else",
    d: "Ideas, partnerships, or anything about the community we have not thought to ask.",
  },
];

async function copyEmail(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(CONTACT_EMAIL);
    return true;
  } catch {
    // Clipboard API is unavailable in some browsers and insecure contexts.
  }
  try {
    const field = document.createElement("textarea");
    field.value = CONTACT_EMAIL;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

function ContactPage() {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (await copyEmail()) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-4 md:px-6">
        <Link to="/" className="flex items-center gap-3 font-mono text-xs uppercase">
          <img src={emblem.url} alt="" className="h-9 w-12 object-contain" />
          The Reference Standard
        </Link>
        <Button asChild variant="ghost" size="icon">
          <Link to="/" aria-label="Back to home" title="Back to home">
            <ArrowLeft />
          </Link>
        </Button>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12 md:px-6 md:py-20">
        <p className="font-mono text-xs uppercase text-primary">Contact</p>
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight md:text-5xl">
          Contact us.
        </h1>
        <p className="mt-5 max-w-2xl leading-relaxed text-muted-foreground">
          One address, one team. Email the admin team and a real person on the
          admin team will read it.
        </p>

        <section
          aria-labelledby="email-heading"
          className="mt-10 border border-border bg-secondary p-6 md:p-8"
        >
          <h2 id="email-heading" className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Email
          </h2>
          <p className="mt-3 break-all font-mono text-xl text-foreground md:text-3xl">
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-primary">
              {CONTACT_EMAIL}
            </a>
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-11 rounded-sm font-mono text-xs uppercase">
              <a href={`mailto:${CONTACT_EMAIL}`}>
                <Mail aria-hidden /> Email us <ArrowUpRight aria-hidden />
              </a>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleCopy}
              className="h-11 rounded-sm font-mono text-xs uppercase"
            >
              {copied ? (
                <>
                  <Check aria-hidden /> Copied
                </>
              ) : (
                <>
                  <Copy aria-hidden /> Copy address
                </>
              )}
            </Button>
          </div>
          <p aria-live="polite" className="mt-4 font-mono text-[10px] uppercase text-muted-foreground">
            {copied ? "Address copied to your clipboard." : "No contact form — email only."}
          </p>
        </section>

        <section aria-labelledby="topics-heading" className="mt-14">
          <h2 id="topics-heading" className="border-b border-border pb-3 font-display text-2xl font-semibold">
            What to email us about
          </h2>
          <ul className="mt-6 grid gap-8 sm:grid-cols-2">
            {topics.map((topic) => (
              <li key={topic.t}>
                <h3 className="font-display text-lg text-foreground">{topic.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{topic.d}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="applying-heading" className="mt-14 border-t border-border pt-8">
          <h2 id="applying-heading" className="font-display text-2xl font-semibold">
            Want to join instead?
          </h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">
            Membership runs through the application form, not email — it asks the
            same questions our staff review.
          </p>
          <Button asChild variant="outline" className="mt-6 rounded-sm font-mono text-xs uppercase">
            <Link to="/apply">
              Apply to TRS <ArrowUpRight aria-hidden />
            </Link>
          </Button>
        </section>

        <section aria-labelledby="crisis-heading" className="mt-14 border-t border-border pt-8">
          <h2 id="crisis-heading" className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            In crisis right now?
          </h2>
          <p className="mt-4 leading-relaxed text-foreground">
            TRS is peer support, not medical care. If you are in crisis, call or
            text 988 (Suicide &amp; Crisis Lifeline, US) or SAMHSA's National
            Helpline at 1-800-662-4357.
          </p>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-6 py-10 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} The Reference Standard</span>
          <Link to="/terms" className="hover:text-foreground">Terms &amp; Membership Agreement</Link>
          <Link to="/" className="hover:text-foreground">
            Back to TRS
          </Link>
        </div>
        <p className="mt-6 border-t border-border pt-6 normal-case tracking-normal">
          Curating the finest, <span className="text-primary">The Reference Standard</span>
        </p>
      </footer>
    </div>
  );
}
