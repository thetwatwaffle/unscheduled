import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { LocationMatchAlert } from "@/components/location-match-alert";
import { MemberTextManager } from "@/components/member-text-editor";
import { WeeklyFeedback } from "@/components/weekly-feedback";
import { EmailPrompt } from "@/components/email-prompt";
import { WhatsNew } from "@/components/whats-new";
import { MemberTimeTracker } from "@/components/member-time-tracker";
import { AppNotificationsDefault } from "@/components/app-notifications-default";
import { deviceUnlockOptions, openDeviceForNavigation } from "@/lib/device-unlock";
import { PrivacyLock } from "@/components/device-safety";
import { VoiceTimeTracker } from "@/components/voice/voice-time-tracker";
import { BadgeRefresh } from "@/components/member-badges";
import { ViewAsBanner } from "@/components/view-as-banner";
import { PgpSessionProvider } from "@/components/pgp-session";
import { SiteVoiceProvider } from "@/components/voice/site-voice";
import { useAccountSession } from "@/components/account-session";
import { supabase } from "@/integrations/supabase/client";
import { AGREEMENT_PATH, MEMBER_AGREEMENT_VERSION } from "@/lib/member-agreement";

const acceptedAgreements = new Set<string>();

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    // The agreement lookup runs alongside the device check, and an acceptance already seen for this
    // version is not asked for again on every page change: an acceptance is never withdrawn.
    const agreementKey = `${data.user.id}:${MEMBER_AGREEMENT_VERSION}`;
    const agreementExempt = location.pathname === "/unlock" || location.pathname === AGREEMENT_PATH;
    const agreement = agreementExempt || acceptedAgreements.has(agreementKey) ? null : supabase.from("member_agreement_acceptances")
      .select("version").eq("user_id", data.user.id).eq("version", MEMBER_AGREEMENT_VERSION).maybeSingle().then((result) => result);
    const device = await openDeviceForNavigation(data.user.id);
    context.queryClient.setQueryData(deviceUnlockOptions.queryKey, device);
    if (device.hasPin && !device.unlocked && location.pathname !== "/unlock") throw redirect({ to: "/unlock", search: { next: location.href } });
    if (!agreement) return;
    const { data: accepted } = await agreement;
    if (accepted) { acceptedAgreements.add(agreementKey); return; }
    // A pre-launch view-as session can see the page but never accepts on the member's behalf.
    const { data: viewing } = await supabase.rpc("view_as_session_active");
    if (viewing !== true) throw redirect({ to: "/agreement" });
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const user = useAccountSession();
  return <PrivacyLock><ViewAsBanner /><PgpSessionProvider userId={user?.id ?? null}><SiteVoiceProvider><MemberTimeTracker /><BadgeRefresh userId={user?.id ?? null} /><VoiceTimeTracker /><AppNotificationsDefault userId={user?.id ?? null} /><Outlet /><WeeklyFeedback /><LocationMatchAlert /><EmailPrompt /><WhatsNew /><MemberTextManager /></SiteVoiceProvider></PgpSessionProvider></PrivacyLock>;
}
