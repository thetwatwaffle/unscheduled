import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pushTokenSchema } from "./push-notifications";

async function noStore() {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
}

export const registerPushDevice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(pushTokenSchema).handler(async ({ context, data }) => {
  await noStore();
  const { error } = await context.supabase.rpc("register_push_device", { _token: data.token });
  return { success: !error };
});

export const removePushDevice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(pushTokenSchema).handler(async ({ context, data }) => {
  await noStore();
  const { error } = await context.supabase.rpc("remove_push_device", { _token: data.token });
  return { success: !error };
});

export const sendTestPush = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await noStore();
  const { data: tokens, error } = await context.supabase.rpc("my_push_devices");
  if (error || !tokens) return { success: false, sent: 0 };
  const { sendPush } = await import("./push-notifications.server");
  let sent = 0;
  for (const token of tokens) {
    try {
      const outcome = await sendPush(token, { title: "The Reference Standard", body: "Notifications are working on this device.", path: "/account" });
      if (outcome === "sent") sent += 1;
      if (outcome === "stale") await context.supabase.rpc("remove_push_device", { _token: token });
    } catch { return { success: false, sent }; }
  }
  return { success: sent > 0, sent };
});
