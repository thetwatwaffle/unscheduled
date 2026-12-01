import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AccountFrame } from "@/components/account-frame";
import { ModerationMemberActions } from "@/components/moderation-member-actions";
import { Input } from "@/components/ui/input";
import { moderationMembersOptions } from "@/lib/moderation-queries";
import { myAccountOptions } from "@/lib/account-queries";
import { securityLevelLabels } from "@/lib/account-schema";
export const Route = createFileRoute("/_authenticated/moderation")({
  head: () => ({ meta: [
    { title: "Member Moderation — The Reference Standard" }, { name: "description", content: "Staff moderation of TRS member access." },
    { property: "og:title", content: "TRS Member Moderation" }, { property: "og:description", content: "Private staff controls for member restrictions." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.canModerate) throw redirect({ to: "/account" });
    await context.queryClient.ensureQueryData(moderationMembersOptions);
  },
  errorComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-4xl px-5 py-16">Moderation could not be loaded. Please refresh.</p></AccountFrame>,
  component: ModerationPage,
});
function ModerationPage() {
  const { data } = useSuspenseQuery(moderationMembersOptions); const [search, setSearch] = useState("");
  const members = data.members.filter((m) => `${m.display_name} ${m.username}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12">
    <p className="font-mono text-xs uppercase text-primary">{securityLevelLabels[data.actorLevel]}</p><h1 className="mt-3 font-display text-4xl font-semibold">Member moderation</h1>
    <Input aria-label="Find member" placeholder="Find member" value={search} onChange={(e) => setSearch(e.target.value)} className="mt-8 h-12" />
    <ul className="mt-6 divide-y divide-border">{members.map((member) => <li key={member.id} className="flex flex-col justify-between gap-4 py-6 sm:flex-row"><div className="min-w-0"><h2 className="break-words font-medium">{member.display_name}</h2><p className="mt-1 break-words text-sm text-muted-foreground">{securityLevelLabels[member.level]}{member.isSelf ? " · You" : ""}</p></div><ModerationMemberActions actorLevel={data.actorLevel} member={member} /></li>)}</ul>
    {members.length === 0 && <p className="mt-6 text-muted-foreground">No matching members.</p>}
  </main></AccountFrame>;
}
