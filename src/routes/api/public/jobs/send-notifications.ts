import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/send-notifications")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const [{ deliverQueuedPushes }, { supabaseAdmin }] = await Promise.all([
      import("@/lib/push-notifications.server"), import("@/integrations/supabase/client.server"),
    ]);
    try {
      return Response.json(await deliverQueuedPushes(supabaseAdmin), { headers: { "Cache-Control": "no-store" } });
    } catch {
      return Response.json({ error: "Notifications were not sent." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  } } },
});
