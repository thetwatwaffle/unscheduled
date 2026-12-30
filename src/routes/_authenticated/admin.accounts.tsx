import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { vendorCustomerLocksOptions, vendorsOptions } from "@/lib/market-queries";
import { secondOwnersOptions } from "@/lib/store-co-owners";
import { StoreSecondOwner } from "@/components/market/store-second-owner";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, UserPlus, Shield, Clock, RefreshCw, Pencil, Link2 } from "lucide-react";
import { formatMemberTime } from "@/lib/member-time";
import { AccountFrame } from "@/components/account-frame";
import { PgpKeyReset } from "@/components/pgp-key-reset";
import { SecurityOfficerPicker } from "@/components/security-officer-picker";
import { inviteAllowance } from "@/lib/invite-rules";
import { invitePermissionsOptions, setInvitePermission } from "@/lib/invite-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { memberAccountsOptions, myAccountOptions } from "@/lib/account-queries";
import { adminRenameMember, createMemberAccount, setSecurityLevel } from "@/lib/accounts.functions";
import { sendVendorApprovedEmail, sendVendorRemovedEmail } from "@/lib/vendor-approval-email.functions";
import { adminRenameMemberSchema, createMemberSchema, securityLevelLabels, securityLevels, type SecurityLevel } from "@/lib/account-schema";

export const Route = createFileRoute("/_authenticated/admin/accounts")({
  head: () => ({ meta: [
    { title: "Manage Member Accounts — The Reference Standard" }, { name: "description", content: "Private TRS administration for staff-created member accounts." },
    { property: "og:title", content: "TRS Account Administration" }, { property: "og:description", content: "Private member account administration for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    await context.queryClient.ensureQueryData(memberAccountsOptions);
  }, component: ManageAccountsPage,
});

function ManageAccountsPage() {
  const { data: members, isFetching } = useSuspenseQuery({ ...memberAccountsOptions, refetchInterval: 60_000 });
  const { data: me } = useQuery(myAccountOptions);
  const queryClient = useQueryClient();
  const createAccount = useServerFn(createMemberAccount);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const element = event.currentTarget;
    const form = new FormData(element);
    const parsed = createMemberSchema.safeParse({ displayName: String(form.get("displayName") ?? ""), password: String(form.get("password") ?? ""), discordUsername: String(form.get("discordUsername") ?? "") });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the account details."); return; }
    setBusy(true);
    try {
      const result = await createAccount({ data: parsed.data });
      if (!result.success) { setError(result.message); return; }
      setSuccess(`${result.message} Login name: ${result.username}`); element.reset(); setVisible(false);
      await queryClient.invalidateQueries({ queryKey: ["member-accounts"] });
    } catch { setError("Account creation failed. Please try again."); }
    finally { setBusy(false); }
  }
  return <AccountFrame signedIn>
    <main className="mx-auto max-w-4xl px-5 py-12 md:py-20">
      <p className="font-mono text-xs uppercase text-primary">Administration</p>
      <h1 className="mt-4 font-display text-4xl font-semibold">Member accounts.</h1>
      <Button asChild variant="outline" className="mt-5"><Link to="/moderation"><Shield /> Moderate members</Link></Button>
      {me && inviteAllowance(me.isOwner, me.level, undefined, me.canGenerateInvites, me.vendorInviteAccess).allowed && <Button asChild variant="outline" className="mt-5 ml-3"><Link to="/admin/invites"><Link2 /> Invite links</Link></Button>}
      <section className="mt-10 border-t border-border pt-8">
        <h2 className="font-display text-2xl">Create account</h2>
        <form onSubmit={submit} className="mt-6 max-w-lg space-y-5">
          <div><label htmlFor="displayName" className="text-sm">Member display name</label><Input id="displayName" name="displayName" required maxLength={80} className="mt-2 h-12" /></div>
          <div><label htmlFor="discordUsername" className="text-sm">Discord username <span className="text-muted-foreground">(optional)</span></label><Input id="discordUsername" name="discordUsername" maxLength={80} autoComplete="off" className="mt-2 h-12" /></div>
          <div><label htmlFor="temporaryPassword" className="text-sm">Temporary password</label><div className="relative mt-2"><Input id="temporaryPassword" name="password" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={12} maxLength={72} className="h-12 pr-12" />
            <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1 h-10 w-10" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide temporary password" : "Show temporary password"} title={visible ? "Hide temporary password" : "Show temporary password"}>{visible ? <EyeOff /> : <Eye />}</Button>
          </div></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {success && <p role="status" className="break-words text-sm text-primary">{success}</p>}
          <Button type="submit" disabled={busy}><UserPlus /> {busy ? "Creating…" : "Create member account"}</Button>
        </form>
      </section>
      <section className="mt-12 border-t border-border pt-8">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl">Members <span className="text-muted-foreground">/ {members.length}</span></h2>
          <Button variant="ghost" size="icon" disabled={isFetching} aria-label="Refresh member time" title="Refresh member time" onClick={() => void queryClient.invalidateQueries({ queryKey: ["member-accounts"] })}><RefreshCw /></Button>
        </div>
        <ul className="mt-5 divide-y divide-border">
          {members.map((member) => <li key={member.id} className="flex flex-wrap items-start justify-between gap-2 py-5">
            <div className="min-w-0"><p className="break-words font-medium">{member.display_name}</p><p className="mt-1 break-words font-mono text-xs text-muted-foreground">{member.username}</p>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground" title={`${(member.totalTimeMs / 3_600_000).toFixed(2)} total hours${member.trackingStartedAt ? ` · Since ${new Date(member.trackingStartedAt).toLocaleDateString()}` : " · Not yet tracked"}`}><Clock className="h-3.5 w-3.5" aria-hidden /> Member time <span className="font-mono text-foreground">{formatMemberTime(member.totalTimeMs)}</span></p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {member.discord_username && <p className="break-words text-sm text-muted-foreground">{member.discord_username}</p>}
              <LevelPicker userId={member.id} name={member.display_name} level={member.level} disabled={member.isSelf} />
              <VendorToggle userId={member.id} name={member.display_name} />
              {me?.isOwner && <InviteAccessToggle userId={member.id} name={member.display_name} />}
            </div>
            <RenameMember userId={member.id} displayName={member.display_name} username={member.username} />
            <PgpKeyReset userId={member.id} name={member.display_name} isSelf={member.isSelf} />
          </li>)}
        </ul>
      </section>
      {me?.isOwner && <SecurityOfficerPicker admins={members.filter((m) => m.level === "admin").map((m) => ({ id: m.id, name: m.display_name }))} />}
    </main>
  </AccountFrame>;
}

function LevelPicker({ userId, name, level, disabled }: { userId: string; name: string; level: SecurityLevel; disabled: boolean }) {
  const queryClient = useQueryClient();
  const change = useServerFn(setSecurityLevel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function onChange(next: SecurityLevel) {
    setBusy(true); setError("");
    try {
      const result = await change({ data: { userId, level: next } });
      if (!result.success) setError(result.message);
      await queryClient.invalidateQueries({ queryKey: ["member-accounts"] });
    } catch { setError("Could not change level."); }
    finally { setBusy(false); }
  }
  return <div>
    <select aria-label={`Security level for ${name}`} value={level} disabled={disabled || busy} title={disabled ? "You can't change your own level" : undefined}
      onChange={(e) => onChange(e.target.value as SecurityLevel)}
      className="h-10 rounded-md border border-border bg-background px-3 text-sm disabled:opacity-60">
      {securityLevels.map((l) => <option key={l} value={l}>{securityLevelLabels[l]}</option>)}
    </select>
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
  </div>;
}

function VendorToggle({ userId, name }: { userId: string; name: string }) {
  const queryClient = useQueryClient();
  const { data: vendors } = useQuery(vendorsOptions);
  const { data: locks } = useQuery(vendorCustomerLocksOptions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const sendApproved = useServerFn(sendVendorApprovedEmail);
  const sendRemoved = useServerFn(sendVendorRemovedEmail);
  const vendor = vendors?.find((v) => v.user_id === userId);
  const { data: seconds } = useQuery(secondOwnersOptions);
  const coOwned = seconds?.find((s) => s.userId === userId);
  async function toggle(on: boolean) {
    if (!on && !window.confirm(`Remove ${name}'s vendor store? Their listings and reviews will be deleted.`)) return;
    setBusy(true); setError("");
    const { error: e } = on ? await supabase.from("vendors").insert({ user_id: userId, name }) : await supabase.from("vendors").delete().eq("user_id", userId);
    if (e) setError("Could not change vendor status.");
    else if (on) {
      const result = await sendApproved({ data: { userId } }).catch(() => ({ sent: false as const, reason: "failed" as const }));
      setNote(result.sent ? "Congratulations email sent."
        : result.reason === "no-email" ? "No congratulations email sent: this member has no confirmed email address."
        : result.reason === "unsubscribed" ? "No congratulations email sent: this member unsubscribed from TRS emails."
        : "The congratulations email could not be sent.");
    } else {
      const result = await sendRemoved({ data: { userId } }).catch(() => ({ sent: false as const, reason: "failed" as const }));
      setNote(result.sent ? "The member was emailed that their store was removed." : result.reason === "no-email" ? "No email sent: this member has no confirmed email address." : "The removal email was not sent.");
    }
    await queryClient.invalidateQueries({ queryKey: ["market"] });
    setBusy(false);
  }
  // Keeps the members this vendor invited inside this vendor's shop and chat room (enforced in the database).
  async function toggleLock(on: boolean) {
    if (!vendor) return;
    setBusy(true); setError("");
    const { data: auth } = await supabase.auth.getUser();
    const { error: e } = on
      ? await supabase.from("vendor_customer_locks").insert({ vendor_id: vendor.id, enabled_by: auth.user?.id ?? null })
      : await supabase.from("vendor_customer_locks").delete().eq("vendor_id", vendor.id);
    if (e) setError("Could not change the invited-customers setting.");
    await queryClient.invalidateQueries({ queryKey: ["market"] });
    setBusy(false);
  }
  return <div>
    <label className="flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
      <input type="checkbox" checked={Boolean(vendor)} disabled={busy || !vendors || Boolean(coOwned)} onChange={(e) => toggle(e.target.checked)} aria-label={`Vendor account for ${name}`} /> Vendor
    </label>
    {vendor && <label className="mt-2 flex min-h-10 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm" title="Members who joined with this vendor's invite link see only this vendor's shop, products and chat room.">
      <input type="checkbox" checked={Boolean(locks?.includes(vendor.id))} disabled={busy || !locks} onChange={(e) => toggleLock(e.target.checked)} aria-label={`Keep ${name}'s invited members to this shop only`} /> Invited members see this shop only
    </label>}
    {vendor && <StoreSecondOwner vendorId={vendor.id} storeName={vendor.name} />}
    {coOwned && <p className="mt-2 text-xs text-muted-foreground">Second owner of {vendors?.find((v) => v.id === coOwned.vendorId)?.name ?? "a store"}.</p>}
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    {note && <p role="status" className="mt-1 text-xs text-muted-foreground">{note}</p>}
  </div>;
}

/** Owners only: lets this member generate invite links, both the one-time link and the 24-hour link. */
function InviteAccessToggle({ userId, name }: { userId: string; name: string }) {
  const queryClient = useQueryClient();
  const { data: allowed } = useQuery(invitePermissionsOptions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle(on: boolean) {
    setBusy(true); setError("");
    try { await setInvitePermission(userId, on); }
    catch { setError("Could not change invite access."); }
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["invite-permissions"] }), queryClient.invalidateQueries({ queryKey: ["my-account"] })]);
    setBusy(false);
  }
  return <div>
    <label className="flex min-h-10 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm" title="Lets this member generate one-time invite links and 24-hour invite links, up to 3 unused at a time.">
      <input type="checkbox" checked={Boolean(allowed?.includes(userId))} disabled={busy || !allowed} onChange={(e) => toggle(e.target.checked)} aria-label={`Invite links for ${name}`} /> Can make invite links
    </label>
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
  </div>;
}

function RenameMember({ userId, displayName, username }: { userId: string; displayName: string; username: string }) {
  const queryClient = useQueryClient();
  const rename = useServerFn(adminRenameMember);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    const parsed = adminRenameMemberSchema.safeParse({ userId, displayName: String(form.get("displayName") ?? ""), username: String(form.get("username") ?? "") });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the names."); return; }
    setBusy(true);
    try {
      const result = await rename({ data: parsed.data });
      if (!result.success) { setError(result.message); return; }
      setOpen(false);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["member-accounts"] }), queryClient.invalidateQueries({ queryKey: ["my-account"] })]);
    } catch { setError("The names could not be changed."); }
    finally { setBusy(false); }
  }
  if (!open) return <div className="w-full"><Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label={`Edit names for ${displayName}`}><Pencil /> Edit names</Button></div>;
  return <form onSubmit={submit} className="grid w-full gap-3 rounded-md border border-border p-4 sm:grid-cols-2">
    <div className="min-w-0"><label htmlFor={`dn-${userId}`} className="text-sm">Display name</label><Input id={`dn-${userId}`} name="displayName" defaultValue={displayName} required maxLength={80} className="mt-1" /></div>
    <div className="min-w-0"><label htmlFor={`un-${userId}`} className="text-sm">Login username</label><Input id={`un-${userId}`} name="username" defaultValue={username} required maxLength={80} autoComplete="off" className="mt-1" /></div>
    <p className="text-xs text-muted-foreground sm:col-span-2">Changes made here don't use up the member's own 3 username changes. Let them know their new login username.</p>
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <div className="flex gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save names"}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Cancel</Button></div>
  </form>;
}
