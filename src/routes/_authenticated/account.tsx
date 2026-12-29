import { ResendEmailConfirmation } from "@/components/resend-email-confirmation";
import { XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { useFieldAutosave } from "@/hooks/use-field-autosave";
import { AutosaveStatus } from "@/components/autosave-status";
import { formDraftOptions, draftText, writeFormDraft, clearFormDraft } from "@/lib/form-drafts";
import { KeyRound, Mail, Users, Check, Store, ShoppingBag, Shield, Wallet, Activity, TriangleAlert } from "lucide-react";
import { myStoreOptions } from "@/lib/market-queries";
import { DeviceSafetySettings } from "@/components/device-safety";
import { PgpSettings } from "@/components/pgp-settings";
import { PushNotificationSettings } from "@/components/push-notification-settings";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { myAccountOptions } from "@/lib/account-queries";
import { changePasswordSchema, changeUsernameSchema, isRealEmail, remainingUsernameChanges, USERNAME_CHANGE_LIMIT } from "@/lib/account-schema";
import { changeMyUsername } from "@/lib/accounts.functions";
import { notifyEmailChangeRequested, notifyPasswordChanged } from "@/lib/account-emails.functions";
import { supabase } from "@/integrations/supabase/client";
import { myDisputeLossesOptions } from "@/lib/market-order-queries";
import { DISPUTE_LOSS_BAN_THRESHOLD } from "@/lib/market-orders";
import { LOGIN_HISTORY_RETENTION_DAYS, myLoginHistoryOptions } from "@/lib/login-history";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({ meta: [
    { title: "My Account — The Reference Standard" }, { name: "description", content: "Manage your TRS member account, email address, and password." },
    { property: "og:title", content: "TRS Member Account" }, { property: "og:description", content: "Private account settings for TRS members." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }), loader: ({ context }) => context.queryClient.ensureQueryData(myAccountOptions), component: AccountPage,
});

function AccountPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: myStore } = useQuery(myStoreOptions);
  const { data: disputeLosses } = useQuery(myDisputeLossesOptions);
  const { data: signIns } = useQuery(myLoginHistoryOptions(account.id));
  const queryClient = useQueryClient();
  const { data: draft } = useSuspenseQuery(formDraftOptions(account.id, "account"));
  const autosave = useFieldAutosave(async (key, value) => {
    if (!["username", "email"].includes(key)) return;
    await writeFormDraft(account.id, "account", key, value, queryClient);
  }, "Draft saved. Confirm below to change your account.");
  const [emailStatus, setEmailStatus] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [usernameStatus, setUsernameStatus] = useState("");
  const changeUsername = useServerFn(changeMyUsername);
  // Safety emails are a courtesy: a failure to send must never undo or hide the change itself.
  const warnEmailChange = useServerFn(notifyEmailChangeRequested);
  const warnPasswordChange = useServerFn(notifyPasswordChanged);
  const usernameChangesLeft = remainingUsernameChanges(account.profile.username_change_count);
  async function updateUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget; await autosave.flush(); setUsernameError(""); setUsernameStatus("");
    const parsed = changeUsernameSchema.safeParse({ username: String(new FormData(element).get("username") ?? "") });
    if (!parsed.success) { setUsernameError(parsed.error.issues[0]?.message ?? "Check your login username."); return; }
    setUsernameBusy(true);
    try {
      const result = await changeUsername({ data: parsed.data });
      if (!result.success) { setUsernameError(result.message); return; }
      await clearFormDraft(account.id, "account", "username");
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(account.id, "account").queryKey });
      await queryClient.invalidateQueries({ queryKey: myAccountOptions.queryKey });
      await queryClient.invalidateQueries({ queryKey: ["member-accounts"] });
      setUsernameStatus(`Your login username is now ${result.username}. Use it next time you sign in; your password has not changed.`);
    } catch { setUsernameError("Your login username could not be changed. Please try again."); }
    finally { setUsernameBusy(false); }
  }
  async function updateEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const element = event.currentTarget; await autosave.flush(); setEmailError(""); setEmailStatus(""); setEmailBusy(true);
    const email = String(new FormData(element).get("email") ?? "").trim();
    try {
      const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/auth` });
      if (error) { setEmailError("The email change could not be sent. Please try again or contact the admin team."); return; }
      void warnEmailChange().catch(() => undefined);
      await clearFormDraft(account.id, "account", "email");
      await queryClient.invalidateQueries({ queryKey: formDraftOptions(account.id, "account").queryKey });
      setEmailStatus("Check your new email for a confirmation link. Your email is not changed until confirmed.");
      await queryClient.invalidateQueries({ queryKey: ["my-account"] });
    } catch { setEmailError("Email update failed. Please try again."); }
    finally { setEmailBusy(false); }
  }
  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPasswordError(""); setPasswordStatus("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const parsed = changePasswordSchema.safeParse({ currentPassword: String(form.get("currentPassword") ?? ""), password: String(form.get("password") ?? ""), confirmPassword: String(form.get("confirmPassword") ?? "") });
    if (!parsed.success) { setPasswordError(parsed.error.issues[0]?.message ?? "Check your passwords."); return; }
    setPasswordBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password, current_password: parsed.data.currentPassword });
      if (error) { setPasswordError("Password could not be changed. Check your current password and choose a strong new password."); return; }
      void warnPasswordChange().catch(() => undefined);
      formElement.reset(); setPasswordStatus("Your password has been changed.");
    } catch { setPasswordError("Password update failed. Please try again."); }
    finally { setPasswordBusy(false); }
  }
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-3xl px-5 py-12 md:py-20">
      <p className="font-mono text-xs uppercase text-primary">My account</p>
      <h1 className="mt-4 break-words font-display text-4xl font-semibold">{account.profile.display_name}</h1>
      <p className="mt-3 break-words text-sm text-muted-foreground">Login name: {account.profile.username}</p>
      {account.profile.discord_username && <p className="mt-2 break-words text-sm text-muted-foreground">Discord: {account.profile.discord_username}</p>}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild><Link to="/market"><ShoppingBag /> TRS Markets</Link></Button>
        <Button asChild variant="outline"><Link to="/orders"><ShoppingBag /> My orders</Link></Button>
        {XMR_ESCROW_OFFERED && <Button asChild variant="outline"><Link to="/escrow"><Wallet /> XMR escrow</Link></Button>}
        <Button asChild variant="outline"><Link to="/profile"><Users /> My profile</Link></Button>
        {myStore && <Button asChild variant="outline"><Link to="/vendor"><Store /> My store</Link></Button>}
        {account.canModerate && <Button asChild variant="outline"><Link to="/moderation"><Shield /> Moderate members</Link></Button>}
        {account.isAdmin && <Button asChild variant="outline"><Link to="/admin/accounts"><Users /> Manage accounts</Link></Button>}
        {account.isAdmin && <Button asChild variant="outline"><Link to="/admin/testnet"><Activity /> Node diagnostics</Link></Button>}
      </div>
      {/* Always present, with its line held blank until the record loads, so the settings below do not jump. */}
      <section className="mt-8 border border-border p-5"><h2 className="flex items-center gap-2 font-display text-xl"><TriangleAlert className="text-primary" />Market dispute record</h2><p aria-busy={!disputeLosses} className={`mt-3 text-sm ${disputeLosses?.length ? "text-destructive" : "text-muted-foreground"} ${disputeLosses ? "" : "invisible"}`}>{disputeLosses?.length ?? 0} lost {disputeLosses?.length === 1 ? "dispute" : "disputes"}. {DISPUTE_LOSS_BAN_THRESHOLD} lost disputes result in a permanent ban.</p>{disputeLosses && disputeLosses.length > 0 && <ul className="mt-4 space-y-3">{disputeLosses.map((loss) => <li key={loss.id} className="border-l-2 border-neon-pink pl-3"><p className="break-all font-mono text-xs text-muted-foreground">{loss.order_id}</p><p className="mt-1 text-sm">Awarded to the {loss.winner_side} · {new Date(loss.created_at).toLocaleDateString()}</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">{loss.reason}</p></li>)}</ul>}</section>
      <div className="mt-8"><DeviceSafetySettings /></div>
      <PushNotificationSettings />
      <PgpSettings userId={account.id} name={account.profile.display_name} />
      <p className="mt-8 text-sm text-muted-foreground">Username and email typing saves as a private draft when you leave a field. Confirm below to apply it. Passwords and security codes are never autosaved.</p>
      <AutosaveStatus status={autosave.status} error={autosave.error} />
      <section className="mt-10 border-t border-border pt-8">
        <h2 className="flex items-center gap-3 font-display text-2xl"><Users className="text-primary" />Login username</h2>
        <p role="note" className="mt-4 flex items-start gap-2 text-sm leading-6 text-destructive"><TriangleAlert aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" /><span>You can change your login username only {USERNAME_CHANGE_LIMIT} times per account to prevent abuse. {usernameChangesLeft > 0 ? `${usernameChangesLeft} ${usernameChangesLeft === 1 ? "change remains" : "changes remain"}.` : "You have used all 3 changes. Your login username can no longer be changed."}</span></p>
        <form onSubmit={updateUsername} onBlur={autosave.onBlur} onChange={autosave.onChange} className="mt-5 max-w-lg space-y-4">
          <label htmlFor="login-username" className="block text-sm">New login username</label>
          <Input id="login-username" name="username" autoComplete="username" defaultValue={draftText(draft, "username", account.profile.username)} required maxLength={80} disabled={usernameBusy || usernameChangesLeft === 0} className="h-12" />
          <p className="text-xs leading-5 text-muted-foreground">Your display name, password, profile, and private messages stay unchanged.</p>
          {usernameError && <p role="alert" className="text-sm text-destructive">{usernameError}</p>}
          {usernameStatus && <p role="status" className="break-words text-sm text-primary">{usernameStatus}</p>}
          <Button disabled={usernameBusy || usernameChangesLeft === 0} type="submit"><Check />{usernameBusy ? "Saving…" : "Save login username"}</Button>
        </form>
      </section>
      <section className="mt-10 border-t border-border pt-8">
        <h2 className="flex items-center gap-3 font-display text-2xl"><Mail className="text-primary" /> Email address</h2>
        <p className="mt-3 break-all text-sm text-muted-foreground">{isRealEmail(account.email) ? account.email : "No email address linked."}</p>
        {account.pendingEmail && <p className="mt-2 break-all text-sm text-primary">Awaiting confirmation: {account.pendingEmail}</p>}
        {account.pendingEmail && <ResendEmailConfirmation pendingEmail={account.pendingEmail} className="mt-3 max-w-lg" />}
        <form onSubmit={updateEmail} onBlur={autosave.onBlur} onChange={autosave.onChange} className="mt-5 max-w-lg space-y-4">
          <label htmlFor="email" className="block text-sm">{isRealEmail(account.email) ? "New email address" : "Add your email address"}</label>
          <Input defaultValue={draftText(draft, "email", "")} id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="h-12" />
          {emailError && <p role="alert" className="text-sm text-destructive">{emailError}</p>}
          {emailStatus && <p role="status" className="text-sm text-primary">{emailStatus}</p>}
          <Button disabled={emailBusy} type="submit"><Mail /> {emailBusy ? "Sending…" : "Confirm email address"}</Button>
        </form>
      </section>
      <section className="mt-12 border-t border-border pt-8">
        <h2 className="flex items-center gap-3 font-display text-2xl"><Shield className="text-primary" /> My sign-ins</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Addresses your account signed in from over the last {LOGIN_HISTORY_RETENTION_DAYS} days. Only you, the owner and the security officer can see these. If you don't recognise one, change your password and contact the team.</p>
        <ul className="mt-5 space-y-2 text-sm">{(signIns ?? []).slice(0, 20).map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-l-2 border-border pl-3"><span className="min-w-0 break-words"><span className="font-mono">{r.ip}</span><span className="block text-xs text-muted-foreground">{r.device}</span></span><time className="shrink-0 text-xs text-muted-foreground">{new Date(r.signed_in_at).toLocaleString()}</time></li>)}</ul>
        {signIns && signIns.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No sign-ins recorded yet. Your next sign-in will appear here.</p>}
      </section>
      <section className="mt-12 border-t border-border pt-8">
        <h2 className="flex items-center gap-3 font-display text-2xl"><KeyRound className="text-primary" /> Change password</h2>
        <form onSubmit={updatePassword} className="mt-5 max-w-lg space-y-4">
          <div><label htmlFor="currentPassword" className="text-sm">Current password</label><Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required className="mt-2 h-12" /></div>
          <div><label htmlFor="newPassword" className="text-sm">New password</label><Input id="newPassword" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className="mt-2 h-12" /></div>
          <div><label htmlFor="confirmPassword" className="text-sm">Confirm new password</label><Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className="mt-2 h-12" /></div>
          {passwordError && <p role="alert" className="text-sm text-destructive">{passwordError}</p>}
          {passwordStatus && <p role="status" className="flex items-center gap-2 text-sm text-primary"><Check className="h-4 w-4" />{passwordStatus}</p>}
          <Button disabled={passwordBusy} type="submit"><KeyRound /> {passwordBusy ? "Saving…" : "Change password"}</Button>
        </form>
      </section>
    </main>
  </AccountFrame>;
}