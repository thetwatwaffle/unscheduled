import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Check, MessageSquare } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { myAccountOptions } from "@/lib/account-queries";
import { adminFeedbackOptions } from "@/lib/member-feedback";
import { supabase } from "@/integrations/supabase/client";
export const Route = createFileRoute("/_authenticated/admin/feedback")({
 head: () => ({ meta: [{ title: "Member Feedback — TRS Administration" }, { name: "description", content: "Private weekly member feedback for TRS admins." }, { property: "og:title", content: "TRS Member Feedback" }, { property: "og:description", content: "Review member suggestions and experiences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
 loader: async ({ context }) => { const account = await context.queryClient.ensureQueryData(myAccountOptions); if (!account.isAdmin) throw redirect({ to: "/vault" }); await context.queryClient.ensureQueryData(adminFeedbackOptions); },
 component: FeedbackPage,
});
function FeedbackPage() {
 const { data } = useSuspenseQuery(adminFeedbackOptions);
 const client = useQueryClient();
 const [unread, setUnread] = useState(true);
 const [busy, setBusy] = useState<string | null>(null);
 const [error, setError] = useState("");
 async function review(id: string) {
  setBusy(id); setError("");
  try { const result = await supabase.rpc("review_member_feedback", { _id: id }); if (result.error) throw new Error("Feedback could not be marked reviewed."); await client.invalidateQueries({ queryKey: ["admin-feedback"] }); }
  catch (e) { setError(e instanceof Error ? e.message : "Please try again."); } finally { setBusy(null); }
 }
 const rows = unread ? data.filter(row => !row.reviewed_at) : data;
 return <AccountFrame signedIn><main className="mx-auto max-w-4xl px-5 py-12"><p className="font-mono text-xs uppercase text-primary">Administration · Member experience</p><h1 className="mt-3 flex items-center gap-3 font-display text-3xl font-semibold"><MessageSquare className="size-8 shrink-0" />Weekly feedback</h1><label className="mt-6 flex items-center gap-3 text-sm"><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} />Unreviewed only · {data.filter(row => !row.reviewed_at).length}</label>{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}<ul className="mt-7 divide-y divide-border">{rows.map(row => <li key={row.id} className="py-6"><div className="flex flex-wrap justify-between gap-2"><h2 className="break-words font-semibold">{row.profiles?.display_name ?? "Member"}</h2><time className="text-xs text-muted-foreground">{new Date(row.submitted_at).toLocaleString()}</time></div><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{row.body}</p>{row.reviewed_at ? <p className="mt-4 text-xs text-muted-foreground">Reviewed {new Date(row.reviewed_at).toLocaleString()}</p> : <Button className="mt-4" variant="outline" disabled={busy !== null} onClick={() => void review(row.id)}><Check />{busy === row.id ? "Saving…" : "Mark reviewed"}</Button>}</li>)}</ul>{rows.length === 0 && <p className="mt-8 text-sm text-muted-foreground">No feedback waiting here.</p>}</main></AccountFrame>;
}
