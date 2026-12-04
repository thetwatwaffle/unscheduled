import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const KIND: Record<string, string> = { new_address: "Signed in from a new address", simultaneous_sessions: "Signed in from two addresses at once" };

/** Unreviewed security alerts; visible only to the owner and the security officer (RLS). */
export function SecurityAlerts({ names }: { names: Map<string, string> }) {
  const client = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["security-alerts"], refetchInterval: 30000, queryFn: async () => {
    const { data, error } = await supabase.from("account_security_alerts").select("id,user_id,kind,details,created_at").is("reviewed_at", null).order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error("Alerts unavailable.");
    return data;
  } });
  async function review(id: string) {
    await supabase.rpc("review_security_alert", { _id: id });
    await client.invalidateQueries({ queryKey: ["security-alerts"] });
  }
  return <section className="mt-8 border border-border p-5">
    <h2 className="flex items-center gap-2 font-display text-xl"><BellRing className="shrink-0 text-primary" />Open alerts <span className="text-muted-foreground">/ {data.length}</span></h2>
    {data.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No open alerts.</p> :
      <ul className="mt-4 divide-y divide-border">{data.map((a) => {
        const d = (a.details ?? {}) as { address?: string; addresses?: string[]; device?: string };
        return <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm">
          <span className="min-w-0 break-words"><strong>{names.get(a.user_id) ?? "Member"}</strong> · {KIND[a.kind] ?? a.kind}
            <span className="block font-mono text-xs text-muted-foreground">{d.address ?? d.addresses?.join(" + ")}{d.device ? ` · ${d.device}` : ""} · {new Date(a.created_at).toLocaleString()}</span></span>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => review(a.id)}>Reviewed</Button>
        </li>;
      })}</ul>}
  </section>;
}
