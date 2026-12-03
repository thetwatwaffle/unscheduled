import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MapPin, PencilLine } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { allMemberTextOptions, allSitePageMarksOptions } from "@/lib/member-access-queries";
import { MemberTextEditDialog, type TextSelection } from "@/components/member-text-editor";

export const Route = createFileRoute("/_authenticated/admin/content")({
  head: () => ({ meta: [
    { title: "Website Content & Placement Marks — The Reference Standard" },
    { name: "description", content: "Private administration of editable wording and placement marks throughout the TRS website." },
    { property: "og:title", content: "TRS Website Content" }, { property: "og:description", content: "Private website wording and placement-mark administration for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.canEditContent) throw redirect({ to: "/account" });
    await Promise.all([
      context.queryClient.ensureQueryData(allMemberTextOptions),
      context.queryClient.ensureQueryData(allSitePageMarksOptions),
    ]);
  },
  component: ContentPage,
});

function ContentPage() {
  const { data: rows } = useSuspenseQuery(allMemberTextOptions);
  const { data: marks } = useSuspenseQuery(allSitePageMarksOptions);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const client = useQueryClient();
  return <AccountFrame signedIn><main className="mx-auto max-w-5xl px-5 py-12 md:px-6 md:py-16">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Administration</p><h1 className="mt-3 font-display text-4xl font-semibold">Website content.</h1>
    <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Use <strong className="text-foreground">Edit website</strong> on any public or signed-in page. Choose Edit text to change static wording, or Mark a spot to record an exact location for a future addition. Save applies staged changes; Discard removes them.</p>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Only Admin, TRS and TheTwatWaffler can edit or see placement marks. Member data and message content are not site copy.</p>
    <div className="mt-7 flex flex-wrap gap-3"><Button variant="outline" onClick={() => void Promise.all([
      client.invalidateQueries({ queryKey: ["member-text"] }),
      client.invalidateQueries({ queryKey: ["site-page-marks"] }),
    ])}>Refresh saved content</Button></div>
    <section className="mt-10"><h2 className="font-display text-2xl">Saved text <span className="text-muted-foreground">/ {rows.length}</span></h2>
      {!rows.length ? <p className="mt-5 border-y border-border py-8 text-sm text-muted-foreground">No custom wording yet. Your original website text is unchanged.</p> : <ul className="mt-5 divide-y divide-border border-y border-border">{rows.map((row) => <li key={row.id} className="py-5">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><p className="font-mono text-xs text-primary">{row.route_path}</p><p className="mt-3 whitespace-pre-wrap break-words text-sm">{row.replacement_text}</p><p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">Original: {row.source_text}</p></div><Button variant="outline" size="sm" onClick={() => setSelection({ id: row.id, routePath: row.route_path, sourceText: row.source_text, replacementText: row.replacement_text })}><PencilLine />Edit</Button></div>
      </li>)}</ul>}
    </section>
    <section className="mt-12"><h2 className="font-display text-2xl">Placement marks <span className="text-muted-foreground">/ {marks.length}</span></h2>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">These private records identify the exact element and relative position selected on each page. To change or remove one, open its page and click its purple pin.</p>
      {!marks.length ? <p className="mt-5 border-y border-border py-8 text-sm text-muted-foreground">No placement marks yet.</p> : <ul className="mt-5 space-y-4">{marks.map((mark) => <li key={mark.id} className="border border-border p-4">
        <div className="flex items-start gap-3"><MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /><div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-primary">{mark.routePath}</p>
          <p className="mt-2 break-words text-sm font-medium">{mark.note || mark.anchorText}</p>
          {mark.note ? <p className="mt-1 break-words text-xs text-muted-foreground">At: {mark.anchorText}</p> : null}
          <p className="mt-3 break-all font-mono text-[11px] leading-5 text-muted-foreground">{mark.selector}</p>
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">Relative position: {Math.round(mark.offsetX * 100)}% across, {Math.round(mark.offsetY * 100)}% down · Page point: {mark.pageX}, {mark.pageY}</p>
        </div></div>
      </li>)}</ul>}
    </section>
    {selection ? <MemberTextEditDialog key={selection.id} selection={selection} onClose={() => setSelection(null)} /> : null}
  </main></AccountFrame>;
}
