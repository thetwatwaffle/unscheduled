import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const statusSchema = z.object({
  hasPin: z.boolean(), unlocked: z.boolean(), remainingMs: z.number().int().min(0).max(30 * 60_000),
});
export type DeviceUnlockStatus = z.infer<typeof statusSchema>;
export async function readDeviceUnlockStatus(): Promise<DeviceUnlockStatus> {
  const { data, error } = await supabase.rpc("privacy_unlock_status");
  if (error) throw new Error("Unlock code status unavailable.");
  return statusSchema.parse(data);
}
export const deviceUnlockOptions = queryOptions({
  queryKey: ["privacy-unlock-status"], queryFn: readDeviceUnlockStatus,
  staleTime: 0, retry: false, refetchInterval: 10_000, refetchOnWindowFocus: "always" as const,
});

// A new page lifetime revokes, never grants, authority. This marker is only an extra lock signal.
let openedUser: string | null = null;
let opening: Promise<void> | undefined;
export async function openDeviceForNavigation(userId: string) {
  if (openedUser !== userId) { openedUser = userId; opening = undefined; }
  if (!opening) {
    opening = (async () => {
      const { error } = await supabase.rpc("lock_privacy_session");
      if (error) throw new Error("Unlock code status unavailable.");
    })();
  }
  try { await opening; }
  catch (error) { opening = undefined; throw error; }
  return readDeviceUnlockStatus();
}
