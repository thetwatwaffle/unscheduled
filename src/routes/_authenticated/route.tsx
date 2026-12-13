import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { LocationMatchAlert } from "@/components/location-match-alert";
import { MemberTextManager } from "@/components/member-text-editor";
import { WeeklyFeedback } from "@/components/weekly-feedback";
import { MemberTimeTracker } from "@/components/member-time-tracker";
import { deviceUnlockOptions, openDeviceForNavigation } from "@/lib/device-unlock";
import { PrivacyLock } from "@/components/device-safety";
import { PgpSessionProvider } from "@/components/pgp-session";
import { useAccountSession } from "@/components/account-session";
import { supabase } from "@/integrations/supabase/client";
import { AGREEMENT_PATH, MEMBER_AGREEMENT_VERSION } from "@/lib/member-agreement";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const device = await openDeviceForNavigation(data.user.id);
    context.queryClient.setQueryData(deviceUnlockOptions.queryKey, device);
    if (device.hasPin && !device.unlocked && location.pathname !== "/unlock") throw redirect({ to: "/unlock", search: { next: location.href } });
    if (location.pathname === "/unlock" || location.pathname === AGREEMENT_PATH) return;
    const { data: accepted } = await supabase.from("member_agreement_acceptances")
      .select("version").eq("user_id", data.user.id).eq("version", MEMBER_AGREEMENT_VERSION).maybeSingle();
    if (!accepted) throw redirect({ to: "/agreement" });
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const user = useAccountSession();
  return <PrivacyLock><PgpSessionProvider userId={user?.id ?? null}><MemberTimeTracker /><Outlet /><WeeklyFeedback /><LocationMatchAlert /><MemberTextManager /></PgpSessionProvider></PrivacyLock>;
}
