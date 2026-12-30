import { XMR_ESCROW_OFFERED } from "@/lib/escrow-availability";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addSecondOwner, removeSecondOwner, secondOwnersOptions, sharedWith, storeOwnerAccountsOptions } from "@/lib/store-co-owners";

/** Admin control under a vendor's row: gives the store a second owner with the same powers, or takes them off. */
export function StoreSecondOwner({ vendorId, storeName }: { vendorId: string; storeName: string }) {
  const queryClient = useQueryClient();
  const { data: seconds } = useQuery(secondOwnersOptions);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const second = seconds?.find((s) => s.vendorId === vendorId);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); setUsername(""); await queryClient.invalidateQueries({ queryKey: ["market"] }); }
    catch (e) { setError(e instanceof Error ? e.message : "That could not be saved."); }
    finally { setBusy(false); }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!username.trim()) { setError("Type the member's username."); return; }
    void run(() => addSecondOwner(vendorId, username));
  }
  function remove() {
    if (!second || !window.confirm(`Remove ${second.username} as second owner of ${storeName}? They lose access to the store at once; its listings and orders stay.`)) return;
    void run(() => removeSecondOwner(vendorId));
  }

  if (!seconds) return null;
  return <div className="mt-2 rounded-md border border-border px-3 py-2 text-sm">
    <p className="font-medium">Second owner</p>
    {second
      ? <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><span className="min-w-0 truncate">{second.username}</span><Button type="button" size="sm" variant="outline" disabled={busy} onClick={remove}>Remove</Button></div>
      : <form onSubmit={add} className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" maxLength={64} autoCapitalize="none" autoCorrect="off" aria-label={`Username of the second owner for ${storeName}`} className="h-9" />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>Add</Button>
        </form>}
    <p className="mt-1 text-xs text-muted-foreground">Same powers as the vendor.{XMR_ESCROW_OFFERED && " Escrow payouts still go to the vendor's balance."}</p>
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
  </div>;
}

/** On My store: tells each owner who they share the store with. Hidden for a store with one owner. */
export function StoreSharedNote({ vendorId, viewerId }: { vendorId: string; viewerId: string }) {
  const { data: owners } = useQuery(storeOwnerAccountsOptions(vendorId));
  const other = owners ? sharedWith(owners, viewerId) : null;
  if (!other) return null;
  return <p className="mt-4 rounded-md border border-border px-4 py-3 text-sm text-muted-foreground">You share this store with <span className="font-medium text-foreground">{other}</span>. You can both change everything here and handle its orders.{XMR_ESCROW_OFFERED && <> Escrow payouts go to {owners?.find((o) => o.isFirstOwner)?.userId === viewerId ? "your" : `${other}'s`} balance.</>} Only an admin can add or remove an owner.</p>;
}
