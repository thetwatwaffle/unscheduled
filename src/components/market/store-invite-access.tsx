import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserMinus, UserPlus } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CUSTOMER_LINK_MAX_JOINS, INVITE_TTL_HOURS, VENDOR_INVITE_GRANT_LIMIT } from "@/lib/invite-rules";
import { giveInviteAccess, inviteCustomersOptions, removeInviteAccess, type InviteCustomer } from "@/lib/store-invite-access";

/** My store: the vendor chooses up to five customers who may make invite links, and can take that back. */
export function StoreInviteAccess({ vendorId }: { vendorId: string }) {
  const queryClient = useQueryClient();
  const { data: customers, isError } = useQuery(inviteCustomersOptions(vendorId));
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [removing, setRemoving] = useState<InviteCustomer | null>(null);
  const full = (customers?.length ?? 0) >= VENDOR_INVITE_GRANT_LIMIT;
  const refresh = () => queryClient.invalidateQueries({ queryKey: inviteCustomersOptions(vendorId).queryKey });

  async function add(event: FormEvent) {
    event.preventDefault(); setMsg(""); setErr("");
    const wanted = username.trim();
    if (!wanted) { setErr("Type the member's username."); return; }
    setBusy(true);
    try { await giveInviteAccess(vendorId, wanted); setUsername(""); await refresh(); setMsg(`${wanted} can now make invite links.`); }
    catch (error) { setErr(error instanceof Error ? error.message : "Invite access could not be given. Please try again."); }
    finally { setBusy(false); }
  }
  async function remove(customer: InviteCustomer) {
    setBusy(true); setMsg(""); setErr("");
    try { await removeInviteAccess(vendorId, customer.userId); await refresh(); setMsg(`${customer.name} can no longer make invite links.`); }
    catch (error) { setErr(error instanceof Error ? error.message : "Invite access could not be removed. Please try again."); }
    finally { setBusy(false); setRemoving(null); }
  }

  return <section aria-labelledby="invite-access-heading" className="mt-12 border-t border-border pt-8">
    <h2 id="invite-access-heading" className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-2xl"><UserPlus className="h-5 w-5 shrink-0 text-primary" aria-hidden /> Customer invite access <span className="whitespace-nowrap text-base text-muted-foreground">/ {customers?.length ?? 0} of {VENDOR_INVITE_GRANT_LIMIT}</span></h2>
    <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">Let up to {VENDOR_INVITE_GRANT_LIMIT} of your customers make invite links. They can make as many links as they need; each link lasts {INVITE_TTL_HOURS} hours and lets up to {CUSTOMER_LINK_MAX_JOINS} people join. They cannot make a link with no limit on people. Everyone who joins is connected to your store. Remove a customer at any time; their links stop working straight away.</p>
    <form onSubmit={add} className="mt-5 grid max-w-md grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
      <div className="min-w-0"><label htmlFor="invite-access-username" className="text-sm">Customer's username</label>
        <Input id="invite-access-username" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={full} className="mt-2" /></div>
      <Button type="submit" disabled={busy || full}>{busy && !removing ? "Adding…" : "Give access"}</Button>
    </form>
    {full && <p className="mt-2 text-xs text-muted-foreground">You have given access to {VENDOR_INVITE_GRANT_LIMIT} customers. Remove one to add another.</p>}
    {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
    {msg && <p role="status" className="mt-3 text-sm text-primary">{msg}</p>}
    {isError && <p role="alert" className="mt-3 text-sm text-destructive">Your invite list could not be loaded. Please refresh.</p>}
    {customers && (customers.length ? <ul className="mt-5 divide-y divide-border">{customers.map((customer) => <li key={customer.userId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm">
      <div className="min-w-0"><p className="break-words font-medium">{customer.name}</p>
        <p className="mt-1 text-xs text-muted-foreground">Since {new Date(customer.grantedAt).toLocaleDateString([], { dateStyle: "medium" })} · {customer.joined} joined through their links</p></div>
      <Button type="button" variant="ghost" size="sm" className="shrink-0" disabled={busy} onClick={() => setRemoving(customer)}><UserMinus /> Remove</Button>
    </li>)}</ul> : <p className="mt-5 text-sm text-muted-foreground">Nobody has invite access from your store yet.</p>)}
    <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open && !busy) setRemoving(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle className="break-words">Remove invite access from {removing?.name}?</AlertDialogTitle>
        <AlertDialogDescription>They can no longer make invite links, and every link of theirs stops working now. Members who already joined through their links keep their accounts.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep access</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); if (removing) void remove(removing); }}>{busy ? "Removing…" : "Remove access"}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}
