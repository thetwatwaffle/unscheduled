import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PencilLine } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { allMemberTextOptions } from "@/lib/member-access-queries";
import { MemberTextEditDialog, type TextSelection } from "@/components/member-text-editor";

export const Route = createFileRoute("/_authenticated/admin/content")({
  head: () => ({ meta: [
    { title: "Member Page Text — The Reference Standard" },
    { name: "description", content: "Private administration of editable wording throughout the TRS member portal." },
    { property: "og:title", content: "TRS Member Page Text" }, { property: "og:description", content: "Private member-page wording administration for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    await context.queryClient.ensureQueryData(allMemberTextOptions);
  },
  component: ContentPage,
});

function ContentPage() {
  const { data: rows } = useSuspenseQuery(allMemberTextOptions);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const client = useQueryClient();
  return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12 md:px-6 md:py-16">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Administration</p><h1 className="mt-3 font-display text-4xl font-semibold">Member-page text.</h1>
    <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Use <strong className="text-foreground">Edit page text</strong> on any signed-in page, then click the wording you want to change. Static headings, buttons, notices and explanations are supported; member data and message content are not site copy.</p>
    <div className="mt-7 flex flex-wrap gap-3"><Button variant="outline" onClick={() => void client.invalidateQueries({ queryKey: ["member-text"] })}>Refresh saved text</Button></div>
    <section className="mt-10"><h2 className="font-display text-2xl">Saved changes <span className="text-muted-foreground">/ {rows.length}</span></h2>
      {!rows.length ? <p className="mt-5 border-y border-border py-8 text-sm text-muted-foreground">No custom wording yet. Your original website text is unchanged.</p> : <ul className="mt-5 divide-y divide-border border-y border-border">{rows.map((row) => <li key={row.id} className="py-5">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><p className="font-mono text-xs text-primary">{row.route_path}</p><p className="mt-3 whitespace-pre-wrap break-words text-sm">{row.replacement_text}</p><p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">Original: {row.source_text}</p></div><Button variant="outline" size="sm" onClick={() => setSelection({ id: row.id, routePath: row.route_path, sourceText: row.source_text, replacementText: row.replacement_text })}><PencilLine />Edit</Button></div>
      </li>)}</ul>}
    </section>
    {selection ? <MemberTextEditDialog key={selection.id} selection={selection} onClose={() => setSelection(null)} /> : null}
  </main></AccountFrame>;
}
