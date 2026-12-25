import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Link2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelInviteLink, createInviteLink, getInviteLinks } from "@/lib/invites.functions";
import { INVITE_TTL_HOURS } from "@/lib/invite-rules";

const statusLabel = { open: "Unused", used: "Used", expired: "Expired", cancelled: "Cancelled" } as const;
const multiStatusLabel = { open: "Active 24-hour link", used: "24-hour link full", expired: "24-hour link ended", cancelled: "24-hour link shut down" } as const;

export function InviteLinks() {
  const queryClient = useQueryClient();
  const load = useServerFn(getInviteLinks);
  const create = useServerFn(createInviteLink);
  const cancel = useServerFn(cancelInviteLink);
  const { data, isError } = useQuery({ queryKey: ["invite-links"], queryFn: () => load(), refetchInterval: 60_000 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [openList, setOpenList] = useState("");
  const atLimit = data ? data.maxOpen !== null && data.openCount >= data.maxOpen : false;
  async function generate(multiUse = false) {
    setBusy(true); setError(""); setLink("");
    try {
      const result = await create({ data: { ...(vendorId ? { vendorId } : {}), ...(multiUse ? { multiUse } : {}) } });
      if (!result.success) { setError(result.message); return; }
      // The token sits after "#", which browsers never send to the server or record as a visited page.
      setLink(`${window.location.origin}/invite#${result.token}`);
      await queryClient.invalidateQueries({ queryKey: ["invite-links"] });
    } catch { setError("The link could not be created. Please try again."); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); toast.success("Invite link copied."); }
    catch { toast.error("Copy failed. Select the link and copy it by hand."); }
  }
  async function remove(id: string) {
    try { await cancel({ data: { id } }); await queryClient.invalidateQueries({ queryKey: ["invite-links"] }); }
    catch { toast.error("The link could not be cancelled."); }
  }
  return <section className="mt-12 border-t border-border pt-8">
    <h2 className="font-display text-2xl">Invite links</h2>
    <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">{data && data.linkJoins !== null ? `Each link works for ${INVITE_TTL_HOURS} hours and lets up to ${data.linkJoins} people create an account. Make as many links as you need, and shut one down below if it gets shared where it shouldn't.`
      : <>Each one-time link creates one account, then stops working. Unused links expire after {INVITE_TTL_HOURS} hours.{data && data.maxOpen !== null ? ` You can have ${data.maxOpen} unused links at a time.` : ""}</>}</p>
    {data?.grantStore && <p className="mt-2 max-w-lg break-words text-sm leading-relaxed text-muted-foreground">{data.grantStore} gave you invite access and can take it back at any time, which also cancels your unused links. People who join with your links are connected to {data.grantStore}.</p>}
    {data && data.vendorChoices.length > 0 && <label className="mt-5 block max-w-lg text-sm">
      <span className="font-medium">Vendor for this new member (optional)</span>
      <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">No vendor chosen</option>
        {data.vendorChoices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <span className="mt-2 block text-xs leading-relaxed text-muted-foreground">While that vendor's "Invited members see this shop only" switch is on in Member accounts, this member sees only that vendor's shop, products and chat room.</span>
    </label>}
    {/* The button waits for the options above it to load, so it appears in its final place instead of being pushed down. */}
    {data || isError ? <Button type="button" className="mt-5" disabled={busy || atLimit} onClick={() => void generate()}><Link2 /> {busy ? "Generating…" : "Generate invite link"}</Button>
      : <p role="status" className="mt-5 text-sm text-muted-foreground">Loading invite links…</p>}
    {data?.canMultiUse && <div className="mt-6 max-w-lg rounded-md border border-border p-4">
      <h3 className="text-sm font-medium">24-hour link for many people</h3>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Anyone with this link can create an account for {INVITE_TTL_HOURS} hours, with no limit on how many. Shut it down below at any time if it gets shared where it shouldn't.{data.vendorChoices.length > 0 ? " The vendor chosen above applies to everyone who joins with it." : ""}</p>
      <Button type="button" variant="outline" className="mt-3" disabled={busy} onClick={() => void generate(true)}><Users /> {busy ? "Generating…" : "Generate 24-hour link"}</Button>
    </div>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {isError && <p role="alert" className="mt-3 text-sm text-destructive">Invite links could not be loaded.</p>}
    {link && <div role="status" className="mt-5 max-w-lg rounded-md border border-primary/40 p-4">
      <p className="text-sm">Copy this link now — it is shown only once.</p>
      <p className="mt-2 select-all break-all font-mono text-xs text-primary">{link}</p>
      <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void copy()}><Copy /> Copy link</Button>
    </div>}
    {data && data.invites.length > 0 && <ul className="mt-6 divide-y divide-border">
      {data.invites.map((invite) => <li key={invite.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm">
        <div className="min-w-0">
          <p><span className={invite.status === "open" ? "text-primary" : "text-muted-foreground"}>{(invite.multiUse ? multiStatusLabel : statusLabel)[invite.status]}</span>{invite.multiUse ? <> · {invite.joined.length}{invite.maxUses !== null ? ` of ${invite.maxUses}` : ""} joined{invite.joined.length > 0 && <> · <button type="button" className="underline underline-offset-2" aria-expanded={openList === invite.id} onClick={() => setOpenList(openList === invite.id ? "" : invite.id)}>{openList === invite.id ? "Hide names" : "Show names"}</button></>}</> : null}{invite.status === "used" && invite.usedBy ? <> by <span className="break-words font-medium">{invite.usedBy}</span></> : null}</p>
          <p className="mt-1 break-words text-xs text-muted-foreground">Created {new Date(invite.createdAt).toLocaleString()} by {invite.createdBy}{invite.vendor ? ` · vendor: ${invite.vendor}` : ""}{invite.status === "open" ? ` · expires ${new Date(invite.expiresAt).toLocaleString()}` : ""}</p>
          {invite.multiUse && openList === invite.id && <p className="mt-1 break-words text-xs">{invite.joined.join(", ")}</p>}
        </div>
        {invite.status === "open" && <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => void remove(invite.id)}><X /> {invite.multiUse ? "Shut down" : "Cancel"}</Button>}
      </li>)}
    </ul>}
  </section>;
}
