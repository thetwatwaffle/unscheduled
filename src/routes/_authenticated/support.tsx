import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight, Check, Copy, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { memberProfilesOptions } from "@/lib/member-profile-queries";

const CONTACT_EMAIL = "Admin@trshub.info";
const ADMIN_CHAT_ACCOUNT_NAME = "thetwatwaffler";

const staffGroups = [
  {
    title: "Founder",
    members: [{ role: "Founder / Admin", name: "TheTwatWaffler" }],
  },
  {
    title: "Admins",
    members: [
      { role: "Admin", name: "Professor Provolone" },
      { role: "Admin", name: "JayDaRasta" },
      { role: "Admin", name: "Kryptic" },
    ],
  },
  {
    title: "Moderators",
    members: [
      { role: "Moderator", name: "Nymphmare" },
      { role: "Moderator", name: "Funky Skunky" },
      { role: "Moderator", name: "Pseyesjay" },
    ],
  },
  {
    title: "Cadre",
    members: [
      { role: "Cadre", name: "Teejmo13" },
      { role: "Cadre", name: "Human" },
      { role: "Cadre", name: "DerpaCheef" },
      { role: "Cadre", name: "Trom" },
      { role: "Cadre", name: "Musesix3" },
    ],
  },
] as const;

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({
    meta: [
      { title: "Member Contact Us — The Reference Standard" },
      { name: "description", content: "Contact TRS staff privately, email the admin team, or find a member of the staff team." },
      { property: "og:title", content: "Contact the TRS team" },
      { property: "og:description", content: "Private member contact options and the TRS staff directory." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(memberProfilesOptions),
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Member contact details could not be loaded. Please refresh.</p></AccountFrame>,
  component: MemberContactPage,
});

function MemberContactPage() {
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const [copied, setCopied] = useState(false);
  const profilesByName = new Map(profiles.map((profile) => [profile.display_name.toLowerCase(), profile]));
  const adminProfile = profilesByName.get(ADMIN_CHAT_ACCOUNT_NAME);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-10 md:px-6 md:py-16">
      <p className="font-mono text-xs uppercase tracking-widest text-primary">Member support</p>
      <h1 className="mt-3 font-display text-4xl font-semibold md:text-6xl">Contact us.</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">Reach the admin team directly or find a member of the TRS staff team without leaving the members portal.</p>

      <div className="mt-9 grid gap-4 md:grid-cols-2">
        <section aria-labelledby="member-email-heading" className="rounded-lg border border-border bg-card p-5 md:p-6">
          <Mail aria-hidden className="size-6 text-primary" />
          <h2 id="member-email-heading" className="mt-5 font-display text-2xl font-semibold">Email the admin team</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">For account help, community concerns, corrections, and anything else.</p>
          <a href={`mailto:${CONTACT_EMAIL}`} className="mt-5 block break-all font-mono text-base text-foreground underline decoration-primary/50 underline-offset-4">{CONTACT_EMAIL}</a>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
            <Button asChild className="min-h-11 flex-1"><a href={`mailto:${CONTACT_EMAIL}`}><Mail aria-hidden />Email us<ArrowUpRight aria-hidden /></a></Button>
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={copyEmail}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Copied" : "Copy address"}</Button>
          </div>
          <p aria-live="polite" className="sr-only">{copied ? "Email address copied." : ""}</p>
        </section>

        <section aria-labelledby="admin-chat-heading" className="rounded-lg border border-border bg-card p-5 md:p-6">
          <MessageCircle aria-hidden className="size-6 text-primary" />
          <h2 id="admin-chat-heading" className="mt-5 font-display text-2xl font-semibold">Private chat with Admin</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Open your encrypted one-to-one conversation with TheTwatWaffler (Founder / Admin). If it is new, the conversation will be started for you.</p>
          {adminProfile ? <Button asChild size="lg" className="mt-6 min-h-12 w-full">
            <Link to="/messages" search={{ member: adminProfile.user_id }}><MessageCircle aria-hidden />Open private Admin chat<ArrowUpRight aria-hidden /></Link>
          </Button> : <p role="alert" className="mt-6 text-sm text-destructive">The Admin chat account is unavailable. Please use email instead.</p>}
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />Messages are encrypted end to end. Your chat keys remain in this browser.</p>
        </section>
      </div>

      <section aria-labelledby="staff-directory-heading" className="mt-12">
        <div className="border-b border-border pb-4">
          <p className="font-mono text-xs uppercase tracking-widest text-primary">The team</p>
          <h2 id="staff-directory-heading" className="mt-2 font-display text-3xl font-semibold">Admins, moderators &amp; Cadre</h2>
        </div>
        <div className="mt-6 grid gap-x-8 gap-y-9 md:grid-cols-2">
          {staffGroups.map((group) => <section key={group.title} aria-labelledby={`staff-${group.title.toLowerCase()}`}>
            <h3 id={`staff-${group.title.toLowerCase()}`} className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{group.title}</h3>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {group.members.map((member) => {
                const profile = profilesByName.get(member.name.toLowerCase());
                return <li key={member.name} className="py-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-primary">{member.role}</p>
                  {profile ? <Link to="/members/$userId" params={{ userId: profile.user_id }} className="mt-1 flex min-h-8 items-center justify-between gap-3 break-words font-display text-xl font-medium hover:text-primary">
                    {member.name}<ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link> : <p className="mt-1 break-words font-display text-xl font-medium">{member.name}</p>}
                </li>;
              })}
            </ul>
          </section>)}
        </div>
      </section>
    </main>
  </AccountFrame>;
}
