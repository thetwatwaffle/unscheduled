import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { endViewAs } from "@/lib/view-as.functions";
import { VIEW_AS_BANNER_HEIGHT, viewAsCurrentOptions } from "@/lib/view-as";

/** Always visible while the Admin account is signed in as a member (pre-launch tool). */
export function ViewAsBanner() {
  const current = useQuery(viewAsCurrentOptions);
  const client = useQueryClient();
  const navigate = useNavigate();
  const end = useServerFn(endViewAs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = current.data?.active === true;
  useEffect(() => {
    if (!active) return;
    document.documentElement.style.setProperty("--view-as-offset", VIEW_AS_BANNER_HEIGHT);
    return () => { document.documentElement.style.removeProperty("--view-as-offset"); };
  }, [active]);
  if (!active) return null;
  async function leave() {
    setBusy(true); setError("");
    try {
      const result = await end();
      if (!result.success) { setError(result.message); return; }
      await client.cancelQueries(); client.clear();
      const { error: sessionError } = await supabase.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken });
      if (sessionError) { setError("Log in again to return to the Admin account."); return; }
      await navigate({ to: "/admin/view-as" });
    } catch { setError("Could not leave. Try again."); }
    finally { setBusy(false); }
  }
  return <div role="status" data-testid="view-as-banner" className="sticky top-0 z-50 flex items-center gap-3 border-b border-[#ff2bd6] bg-background px-3 text-xs" style={{ height: VIEW_AS_BANNER_HEIGHT }}>
    <Eye aria-hidden className="h-4 w-4 shrink-0 text-[#ff2bd6]" />
    <p className="min-w-0 flex-1 truncate">Viewing as <strong>{current.data?.username}</strong> — everything you do is done as them.</p>
    {error && <span role="alert" className="hidden text-destructive sm:inline">{error}</span>}
    <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" disabled={busy} onClick={() => { void leave(); }}>Back to Admin</Button>
  </div>;
}
