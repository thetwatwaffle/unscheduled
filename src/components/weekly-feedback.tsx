import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { MessageSquare, Send } from "lucide-react";
import { useAccountSession } from "./account-session";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { feedbackSchema, feedbackStatusOptions } from "@/lib/member-feedback";
import { isLockdownExempt } from "@/lib/device-safety";
import { locationMatchAlertsOptions } from "@/lib/location-failsafe-queries";

export function WeeklyFeedback() {
  const user = useAccountSession();
  const protectedPage = useRouterState({ select: (s) => s.matches.some(m => m.routeId === "/_authenticated") && s.location.pathname !== "/agreement" });
  if (!user || !protectedPage) return null;
  return <FeedbackPrompt key={user.id} userId={user.id} />;
}

function FeedbackPrompt({ userId }: { userId: string }) {
  const status = useQuery(feedbackStatusOptions(userId));
  // The Admin's undismissed location matches come first; the feedback request waits behind them.
  const adminAccount = isLockdownExempt(userId);
  const alerts = useQuery({ ...locationMatchAlertsOptions, enabled: adminAccount });
  const client = useQueryClient();
  const [body, setBody] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Enter a response."); return; }
    setBusy(true); setError("");
    try {
      const result = await supabase.rpc("submit_member_feedback", { _request_id: requestId, _body: parsed.data });
      if (result.error) throw new Error("Your feedback could not be saved. Please try again.");
      await client.invalidateQueries({ queryKey: ["feedback-status", userId] });
      setBody(""); setRequestId(crypto.randomUUID());
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  }
  // Never sign a member out or conceal recovery controls during an outage.
  if (!status.data?.due) return null;
  if (adminAccount && (alerts.isPending || (alerts.data?.length ?? 0) > 0)) return null;
  return <Dialog.Root open><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[100] bg-background/95" /><Dialog.Content aria-describedby="weekly-feedback-description" onEscapeKeyDown={e => e.preventDefault()} onPointerDownOutside={e => e.preventDefault()} className="fixed left-1/2 top-1/2 z-[101] max-h-[95dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto">
    <form className="my-auto w-full max-w-lg rounded-lg border border-border bg-card p-5 sm:p-8" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <MessageSquare className="size-7 text-primary" aria-hidden />
      <p className="mt-5 font-mono text-xs uppercase text-primary">Weekly member feedback</p>
      <Dialog.Title className="mt-2 font-display text-2xl font-semibold">What would you like to see change?</Dialog.Title>
      <Dialog.Description id="weekly-feedback-description" className="mt-4 text-sm leading-6 text-muted-foreground">Your experience matters. Tell us what could make TRS better, easier to use, or more useful to you.</Dialog.Description>
      <label htmlFor="weekly-feedback" className="mt-5 block text-sm font-medium">Your feedback <span className="text-destructive">*</span></label>
      <Textarea id="weekly-feedback" required maxLength={4000} rows={5} value={body} onChange={e => setBody(e.target.value)} className="mt-2 max-h-48" />
      <p className="mt-2 text-xs leading-5 text-muted-foreground">A response is required every 7 days. None, N/A, or No Comment are welcome if you have nothing to add. Only admins can review your feedback.</p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="mt-5 w-full"><Send aria-hidden />{busy ? "Saving…" : "Submit & continue"}</Button>
    </form>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}