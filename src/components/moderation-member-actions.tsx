import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { VolumeX, Ban, ShieldBan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { moderateMember } from "@/lib/moderation.functions";
import { canModerate, isMuted, type ModerationAction } from "@/lib/moderation-schema";
import type { SecurityLevel } from "@/lib/account-schema";
const labels = { mute: "Mute 24h", ban: "Ban & delete", "ip-ban": "IP ban" };
export function ModerationMemberActions({ actorLevel, member }: { actorLevel: SecurityLevel; member: { id: string; display_name: string; level: SecurityLevel; isSelf: boolean; mutedUntil: string | null; hasIp: boolean; banPending: boolean } }) {
  const client = useQueryClient(); const moderate = useServerFn(moderateMember);
  const [pending, setPending] = useState<ModerationAction | null>(null);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  async function confirm() {
    if (!pending) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await moderate({ data: { userId: member.id, action: pending } });
      if (result.success) setMessage(result.message); else setError(result.message);
      await client.invalidateQueries({ queryKey: ["moderation-members"] });
      await client.invalidateQueries({ queryKey: ["member-accounts"] });
      await client.invalidateQueries({ queryKey: ["market"] });
    } catch { setError("This action could not be completed. Your role may have changed; refresh and try again."); }
    finally { setBusy(false); setPending(null); }
  }
  const muted = isMuted(member.mutedUntil, Date.now());
  return <div className="min-w-0">
    {muted && <p className="mb-2 text-sm text-destructive">Muted until {new Date(member.mutedUntil ?? "").toLocaleString()}</p>}
    {member.banPending && <p className="mb-2 text-sm text-destructive">Account blocked; deletion needs completing.</p>}
    <div className="flex flex-wrap gap-2">{(["mute", "ban", "ip-ban"] as const).filter((action) => canModerate(actorLevel, member.level, action, member.isSelf)).map((action) => <Button key={action} variant={action === "mute" ? "outline" : "destructive"} size="sm" disabled={busy || (action === "ip-ban" && !member.hasIp)} title={action === "ip-ban" && !member.hasIp ? "No verified IP observed yet" : labels[action]} onClick={() => setPending(action)} aria-label={`${labels[action]} ${member.display_name}`}>{action === "mute" ? <VolumeX /> : action === "ban" ? <Ban /> : <ShieldBan />}{labels[action]}</Button>)}</div>
    {message && <p role="status" className="mt-2 text-sm text-primary">{message}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open && !busy) setPending(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle className="break-words">{pending ? labels[pending] : "Moderate"}: {member.display_name}?</AlertDialogTitle><AlertDialogDescription>{pending === "mute" ? "This member will lose access for 24 hours and be signed out. Muting again starts a new 24-hour period." : pending === "ban" ? "Revoke private chat access on every device, then permanently delete this account, login credentials, store, listings, reviews, and cart. Previously downloaded messages cannot be erased from other devices. This cannot be undone in the app." : "Block this account and every IP observed for it, and revoke private chat access on every device. Visitors using those IPs can only access the landing page. Shared connections may block other people, and changing networks can bypass an IP block. Previously downloaded messages cannot be erased from other devices."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void confirm(); }}>{busy ? "Applying…" : "Confirm"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
