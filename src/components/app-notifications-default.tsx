import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { autoEnableAppPush } from "@/lib/push-notifications";
import { registerPushDevice } from "@/lib/push-notifications.functions";

/** Inside the TRS phone app, switches alerts on for a signed-in member who has not turned them off. Renders nothing. */
export function AppNotificationsDefault({ userId }: { userId: string | null }) {
  const register = useServerFn(registerPushDevice);
  useEffect(() => {
    if (!userId) return;
    void autoEnableAppPush(userId, async (token) => (await register({ data: { token } })).success).catch(() => null);
  }, [userId, register]);
  return null;
}
