import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { pgpPublicOptions } from "@/lib/pgp-queries";

export function PgpKeyReset({ userId, name, isSelf }: { userId: string; name: string; isSelf: boolean }) {
  const { data: keys } = useQuery(pgpPublicOptions);
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  if (isSelf || !keys?.some(k => k.user_id === userId)) return message ? <p role="status" className="w-full text-sm text-primary">{message}</p> : null;
  async function reset() {
    setBusy(true); setMessage("");
    const { error } = await supabase.rpc("admin_reset_pgp_keys", { _target: userId });
    setBusy(false); setConfirming(false);
    if (error) return setMessage(error.message.includes("owner") ? "Only the owner can reset an admin's chat keys." : "Chat keys could not be reset.");
    setMessage(`${name}'s chat keys were reset. They can create new ones in Account settings.`);
    await client.invalidateQueries({ queryKey: pgpPublicOptions.queryKey });
  }
  return <div className="w-full">
    {!confirming ? <Button variant="outline" size="sm" onClick={() => setConfirming(true)}><KeyRound />Reset chat keys</Button> : <div role="alertdialog" aria-label="Confirm chat key reset" className="rounded-md border border-destructive/60 p-3 text-sm">
      <p className="text-destructive">Reset {name}'s chat keys? Their PGP conversations are permanently deleted for both sides, and they must create a new passphrase. This is logged.</p>
      <div className="mt-3 flex gap-2"><Button variant="destructive" size="sm" disabled={busy} onClick={() => void reset()}>{busy ? "Resetting…" : "Yes, reset keys"}</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button></div>
    </div>}
    {message && <p role="status" className="mt-2 text-sm text-primary">{message}</p>}
  </div>;
}
