import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const statusSchema = z.object({
  hasPin: z.boolean(), hasPasskey: z.boolean(), hasPush: z.boolean(),
  emailNotifications: z.boolean(), hasPgpKey: z.boolean(), dismissed: z.boolean(),
});
export type SetupStatus = z.infer<typeof statusSchema>;
export type SetupStep = "pin" | "passkey" | "notifications" | "pgp";

export const SETUP_STEPS: Record<SetupStep, { title: string; detail: string; hash: string }> = {
  pin: { title: "Create an unlock code", detail: "A short code that keeps TRS closed if someone else picks up your device.", hash: "device-safety" },
  passkey: { title: "Add a passkey", detail: "Unlock with your fingerprint, face or device PIN instead of typing the code.", hash: "device-safety" },
  notifications: { title: "Turn on notifications", detail: "Get alerts on this device or by email when something needs your attention.", hash: "notifications" },
  pgp: { title: "Create your PGP key", detail: "Needed to send and receive private messages.", hash: "pgp" },
};

/** The steps a member still has to finish. A passkey is only asked for where the browser can make one. */
export function pendingSetupSteps(status: Omit<SetupStatus, "dismissed">, passkeySupported: boolean): SetupStep[] {
  const steps: SetupStep[] = [];
  if (!status.hasPin) steps.push("pin");
  if (!status.hasPasskey && passkeySupported) steps.push("passkey");
  if (!status.hasPush && !status.emailNotifications) steps.push("notifications");
  if (!status.hasPgpKey) steps.push("pgp");
  return steps;
}

export function setupStatusOptions(userId: string) {
  return queryOptions({
    queryKey: ["setup-status", userId], staleTime: 0,
    queryFn: async (): Promise<SetupStatus> => {
      const { data, error } = await supabase.rpc("member_setup_status");
      if (error) throw new Error("Setup status could not be checked.");
      return statusSchema.parse(data);
    },
  });
}
