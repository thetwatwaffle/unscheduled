import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const officerOptions = { queryKey: ["security-officer"], queryFn: async () => {
  const { data, error } = await supabase.from("login_security_settings").select("officer_user_id").maybeSingle();
  if (error) throw new Error("The security officer could not be loaded.");
  return data?.officer_user_id ?? null;
} };

/** Owner-only control for the single Chief Website Security Officer. */
export function SecurityOfficerPicker({ admins }: { admins: { id: string; name: string }[] }) {
  const client = useQueryClient();
  const { data: current, isLoading } = useQuery(officerOptions);
  const [officer, setOfficer] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOfficer(current ?? ""); }, [current]);
  async function save() {
    setBusy(true); setStatus("");
    const { error } = await supabase.rpc("set_security_officer", { _user_id: officer || (null as unknown as string) });
    setStatus(error ? "The security officer could not be saved." : "Security officer saved.");
    await Promise.all([client.invalidateQueries({ queryKey: ["security-officer"] }), client.invalidateQueries({ queryKey: ["login-security-review"] })]);
    setBusy(false);
  }
  return <section className="mt-12 border-t border-border pt-8">
    <h2 className="flex items-center gap-3 font-display text-2xl"><ShieldCheck className="shrink-0 text-primary" />Chief Website Security Officer</h2>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Oversees TRS security and privacy. Only you and this admin can see every member's sign-in addresses.</p>
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <label htmlFor="security-officer" className="sr-only">Security officer</label>
      <select id="security-officer" value={officer} disabled={isLoading || busy} onChange={(e) => setOfficer(e.target.value)} className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">No officer assigned</option>
        {admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <Button disabled={busy || isLoading} onClick={() => void save()}>{busy ? "Saving…" : "Save officer"}</Button>
    </div>
    {status && <p role="status" className="mt-3 text-sm text-primary">{status}</p>}
  </section>;
}
