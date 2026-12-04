import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { PrivacyLock } from "@/components/device-safety";
import { supabase } from "@/integrations/supabase/client";
import { AGREEMENT_PATH, MEMBER_AGREEMENT_VERSION } from "@/lib/member-agreement";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    if (location.pathname === AGREEMENT_PATH) return;
    const { data: accepted } = await supabase.from("member_agreement_acceptances")
      .select("version").eq("user_id", data.user.id).eq("version", MEMBER_AGREEMENT_VERSION).maybeSingle();
    if (!accepted) throw redirect({ to: "/agreement" });
  },
  component: () => <PrivacyLock><Outlet /></PrivacyLock>,
});
