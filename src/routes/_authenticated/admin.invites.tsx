import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AccountFrame } from "@/components/account-frame";
import { InviteLinks } from "@/components/invite-links";
import { myAccountOptions } from "@/lib/account-queries";
import { inviteAllowance } from "@/lib/invite-rules";

export const Route = createFileRoute("/_authenticated/admin/invites")({
  head: () => ({ meta: [
    { title: "Invite Links — TRS Administration" },
    { name: "description", content: "Private management of one-time TRS account invite links." },
    { property: "og:title", content: "TRS Invite Links" },
    { property: "og:description", content: "Private management of one-time account invitations." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!inviteAllowance(account.isOwner, account.level, undefined, account.canGenerateInvites, account.vendorInviteAccess).allowed) throw redirect({ to: "/vault" });
  },
  errorComponent: () => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-4xl px-5 py-16">Invite links could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Not found.</p></AccountFrame>,
  component: InviteLinksPage,
});

function InviteLinksPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
      <p className="font-mono text-xs uppercase text-primary">{account.isOwner || account.level !== "member" ? "Administration" : "Invitations"}</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">Account invitations.</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">Create a one-time link to share with a new member, or review and cancel existing invitations.</p>
      <InviteLinks />
    </main>
  </AccountFrame>;
}