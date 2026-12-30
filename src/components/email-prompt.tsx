import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { sendWelcomeEmailIfDue } from "@/lib/account-emails.functions";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { LogOut, Mail } from "lucide-react";
import { useAccountSession } from "./account-session";
import { ResendEmailConfirmation } from "./resend-email-confirmation";
import { SetupReminder } from "./setup-reminder";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { emailPromptState, linkEmailSchema } from "@/lib/account-schema";
import { viewAsCurrentOptions } from "@/lib/view-as";

const HIDDEN_PATHS = ["/agreement", "/unlock"];

/** Asks every member without a linked email for one, so "Forgot password" can reach them. */
export function EmailPrompt() {
  const user = useAccountSession();
  const protectedPage = useRouterState({ select: (s) => s.matches.some(m => m.routeId === "/_authenticated") && !HIDDEN_PATHS.includes(s.location.pathname) });
  if (!user || !protectedPage) return null;
  return <Prompt key={user.id} userId={user.id} />;
}

/** Asks the server once per browser session whether the welcome email is still owed; the server sends it at most once ever. */
function WelcomeEmailOnce({ userId }: { userId: string }) {
  const send = useServerFn(sendWelcomeEmailIfDue);
  useEffect(() => {
    const key = `trs-welcome-checked:${userId}`;
    try { if (sessionStorage.getItem(key) === "1") return; sessionStorage.setItem(key, "1"); } catch { /* asks again; the server still sends only once */ }
    void send().catch(() => undefined);
  }, [send, userId]);
  return null;
}

function reminderKey(userId: string) { return `trs-email-reminder-seen:${userId}`; }

function Prompt({ userId }: { userId: string }) {
  const account = useQuery(myAccountOptions);
  // An Admin viewing as a member must never link an address on that member's behalf.
  const viewing = useQuery(viewAsCurrentOptions);
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  // Only hides a reminder for this browser session; it grants nothing.
  const [reminded, setReminded] = useState(() => { try { return sessionStorage.getItem(reminderKey(userId)) === "1"; } catch { return false; } });

  // Never block a member because their account details could not be loaded.
  if (!account.data || account.data.id !== userId || viewing.isPending || viewing.data?.active === true) return null;
  const state = emailPromptState(account.data.email, account.data.pendingEmail);
  if (state === "done") return <><WelcomeEmailOnce userId={userId} /><SetupReminder userId={userId} /></>;
  const awaiting = state === "awaiting" && !changing;
  if (awaiting && reminded) return <SetupReminder userId={userId} />;

  function dismissReminder() {
    try { sessionStorage.setItem(reminderKey(userId), "1"); } catch { /* the reminder simply shows again */ }
    setReminded(true);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = linkEmailSchema.safeParse(email);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Enter a valid email address."); return; }
    setBusy(true); setError("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ email: parsed.data }, { emailRedirectTo: `${window.location.origin}/auth` });
      if (updateError) { setError("That email address could not be used. Check it, try a different one, or contact the admin team."); return; }
      await client.invalidateQueries({ queryKey: myAccountOptions.queryKey });
      setChanging(false); setEmail("");
    } catch { setError("Your email address could not be saved. Please try again."); }
    finally { setBusy(false); }
  }
  async function logOut() {
    client.clear(); await supabase.auth.signOut({ scope: "local" }); window.location.assign("/auth");
  }

  return <Dialog.Root open><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[110] bg-background/95" /><Dialog.Content aria-describedby="email-prompt-description" onEscapeKeyDown={e => e.preventDefault()} onPointerDownOutside={e => e.preventDefault()} className="fixed left-1/2 top-1/2 z-[111] max-h-[95dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto">
    <div className="w-full rounded-lg border border-border bg-card p-5 sm:p-8">
      <Mail className="size-7 text-primary" aria-hidden />
      <p className="mt-5 font-mono text-xs uppercase text-primary">Account recovery</p>
      {awaiting ? <>
        <Dialog.Title className="mt-2 font-display text-2xl font-semibold">Confirm your email address</Dialog.Title>
        <Dialog.Description id="email-prompt-description" className="mt-4 text-sm leading-6 text-muted-foreground">We sent a confirmation link to <span className="break-all text-foreground">{account.data.pendingEmail}</span>. Open it to finish. Until you do, “Forgot password” cannot reach you. Check your spam folder if it has not arrived.</Dialog.Description>
        <Button type="button" className="mt-6 w-full" onClick={dismissReminder}>Continue to TRS</Button>
        {account.data.pendingEmail && <ResendEmailConfirmation pendingEmail={account.data.pendingEmail} className="mt-3" />}
        <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => { setChanging(true); setError(""); }}>Use a different email address</Button>
      </> : <form onSubmit={submit} noValidate>
        <Dialog.Title className="mt-2 font-display text-2xl font-semibold">Add your email address</Dialog.Title>
        <Dialog.Description id="email-prompt-description" className="mt-4 text-sm leading-6 text-muted-foreground">If you ever forget your password, this is the only way to get back into your account without starting over. Your email is private: other members never see it, and it is only used for account recovery.</Dialog.Description>
        <label htmlFor="email-prompt-input" className="mt-5 block text-sm font-medium">Email address <span className="text-destructive">*</span></label>
        <Input id="email-prompt-input" type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} className="mt-2 h-12" />
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="mt-5 w-full"><Mail aria-hidden />{busy ? "Sending…" : "Save email address"}</Button>
        {changing && <Button type="button" variant="outline" className="mt-3 w-full" onClick={() => { setChanging(false); setError(""); }}>Back</Button>}
      </form>}
      <button type="button" onClick={() => void logOut()} className="mt-5 inline-flex items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:underline"><LogOut className="size-4" aria-hidden />Log out</button>
    </div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
