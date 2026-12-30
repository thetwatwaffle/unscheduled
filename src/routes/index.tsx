import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, FlaskConical, Sprout, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import emblem from "@/assets/trs-emblem.png.asset.json";
import vaultBanner from "@/assets/trs-vault-banner.png.asset.json";
import shareImage from "@/assets/trs-share-image.png.asset.json";
import { useAccountSession } from "@/components/account-session";
import { LoginNoticeLink } from "@/components/login-notice-link";
import { LandingVisitBeacon } from "@/components/landing-visit-beacon";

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
      { property: "og:url", content: "https://trshub.info/" },
      { property: "og:image", content: `https://trshub.info${shareImage.url}` },
      { property: "og:image:alt", content: "The Reference Standard logo" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `https://trshub.info${shareImage.url}` },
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

const heroWords = [
  { t: "Learn", icon: FlaskConical },
  { t: "Connect", icon: Users },
  { t: "Grow", icon: Sprout },
];

function DiscordMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.7111-.2762-5.548 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0798.0557 19.9 19.9 0 005.9932 2.8947.0777.0777 0 00.084-.0277c.4626-.6234.8736-1.2867 1.226-1.9867a.076.076 0 00-.0416-.1057c-.652-.2472-1.271-.5486-1.872-.8916a.0766.0766 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0777-.0105c3.9278 1.7933 8.18 1.7933 12.061 0a.0739.0739 0 01.0784.0095c.1202.099.246.1981.3728.2924a.0765.0765 0 01-.0066.1276 12.3 12.3 0 01-1.873.8916.0766.0766 0 00-.041.106c.36.7.772 1.3633 1.225 1.9867a.076.076 0 00.084.0286 19.84 19.84 0 006.002-2.8947.0766.0766 0 00.079-.0557c.5-5.177-.838-9.6738-3.549-13.6604a.061.061 0 00-.031-.0286zM8.02 15.3312c-1.183 0-2.157-1.0857-2.157-2.419 0-1.3332.955-2.4189 2.157-2.4189 1.211 0 2.176 1.0952 2.157 2.419 0 1.3332-.955 2.4189-2.157 2.4189zm7.975 0c-1.183 0-2.157-1.0857-2.157-2.419 0-1.3332.955-2.4189 2.157-2.4189 1.211 0 2.176 1.0952 2.157 2.419 0 1.3332-.946 2.4189-2.157 2.4189Z" />
    </svg>
  );
}

function ApplyButton({ className = "" }: { className?: string }) {
  return (
    <Button asChild size="lg" className={`h-12 rounded-sm gap-2.5 px-6 font-mono text-xs uppercase ${className}`}>
    <Link to="/apply"><DiscordMark className="h-4 w-4" /> Apply <ArrowUpRight aria-hidden /></Link>
    </Button>
  );
}

function Index() {
  const user = useAccountSession();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingVisitBeacon />
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 font-mono text-xs uppercase md:px-6">
        <span className="flex items-center gap-3"><img src={emblem.url} alt="" className="h-9 w-12 object-contain" /> TRS / Independent community</span>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="rounded-sm">
            {user ? <Link to="/vault">Enter the Vault</Link> : <LoginNoticeLink />}
          </Button>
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
          <img src={emblem.url} alt="TRS — The Reference Standard, silver lettering with a purple laboratory emblem" width={1536} height={1024} className="mx-auto h-24 w-full object-contain md:h-72" fetchPriority="high" />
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
          <div className="mt-6 flex flex-col items-center gap-5 md:mt-8">
            <ApplyButton />
            <div className="text-center font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground md:text-xs">
              <p>
                Science <span className="text-primary">·</span> Discuss <span className="text-primary">·</span> Research
              </p>
              <ul className="mt-2 flex flex-col items-center gap-1">
                {heroWords.map((w) => (
                  <li key={w.t} className="flex items-center gap-2">
                    <w.icon className="h-3.5 w-3.5 text-primary" aria-hidden />
                    {w.t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {!user && (
          // Empty room for the members-only block below, shown only while a saved sign-in is being
          // checked (see MEMBER_HINT_SCRIPT), so the page does not jump when the block arrives.
          <div aria-hidden className="member-slot mx-auto max-w-6xl px-5 pb-12 md:px-6 md:pb-20">
            <div className="h-4" />
            <div className="mt-3 h-8 md:h-10" />
            <div className="mt-5 aspect-[1672/941] rounded-sm border border-border bg-secondary" />
            <div className="mt-5 h-19 min-[580px]:h-10" />
          </div>
        )}
        {user && (
          <section aria-labelledby="vault-heading" className="mx-auto max-w-6xl px-5 pb-12 md:px-6 md:pb-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Members only</p>
            <h2 id="vault-heading" className="mt-3 font-display text-2xl font-semibold md:text-4xl">
              The Reference Vault
            </h2>
            <Link
              to="/vault"
              className="group mt-5 block overflow-hidden rounded-sm border border-border bg-secondary"
            >
              <img
                src={vaultBanner.url}
                alt="The Reference Vault — the most exclusive corner of the clear net"
                width={1672}
                height={941}
                className="h-auto w-full"
              />
            </Link>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-xl text-sm text-muted-foreground">
                Private members access · The Reference Standard.
              </p>
              <Button asChild size="sm" className="h-10 rounded-sm gap-2 px-5 font-mono text-xs uppercase">
                <Link to="/vault">
                  Enter the Vault <ArrowUpRight aria-hidden />
                </Link>
              </Button>
            </div>
          </section>
        )}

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