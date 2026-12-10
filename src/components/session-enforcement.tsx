import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAccountSession } from "./account-session";
import { supabase } from "@/integrations/supabase/client";
import { accessMessage, type AccessReason } from "@/lib/device-safety";
import { LOGIN_FAILED_MESSAGE } from "@/lib/location-failsafe";
export function SessionEnforcement() {
  const user = useAccountSession(); const router = useRouter(); const client = useQueryClient();
  useEffect(() => {
    let active = true; let checking = false;
    async function check() {
      if (checking || !active) return; checking = true;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const response = await fetch("/api/public/site-access", { cache: "no-store", headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!response.ok || !active) return;
        const status: { ipBanned: boolean; mutedUntil: string | null; accountBlocked: boolean; reason?: AccessReason } = await response.json();
        if (!status.ipBanned && !status.mutedUntil && !status.accountBlocked) return;
        // A password-reset link signs in without the login location check; let the reset finish first.
        if (status.reason === "relogin" && !status.ipBanned && !status.mutedUntil && router.state.location.pathname === "/reset-password") return;
        if (status.mutedUntil) sessionStorage.setItem("trs-access-message", LOGIN_FAILED_MESSAGE);
        else if (status.accountBlocked && !status.ipBanned) sessionStorage.setItem("trs-access-message", accessMessage(status.reason ?? null));
        await client.cancelQueries(); client.clear();
        if (token) await supabase.auth.signOut({ scope: "local" });
        if (!active) return;
        const destination = status.ipBanned ? "/" : "/auth";
        if (router.state.location.pathname !== destination) await router.navigate({ to: destination, replace: true });
      } catch { /* Access checks on requests and RLS remain authoritative if polling is offline. */ }
      finally { checking = false; }
    }
    void check();
    const timer = window.setInterval(() => { void check(); }, 10000);
    const focus = () => { void check(); };
    window.addEventListener("focus", focus);
    const unsubscribe = router.subscribe("onResolved", () => { void check(); });
    // Site lockdown reaches signed-in browsers at once; the timer above remains the fallback.
    const channel = user?.id ? supabase.channel(`site-lockdown-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "site_lockdown" }, () => { void check(); }).subscribe() : null;
    return () => { active = false; if (channel) void supabase.removeChannel(channel); window.clearInterval(timer); window.removeEventListener("focus", focus); unsubscribe(); };
  }, [user?.id, router, client]);
  return null;
}
