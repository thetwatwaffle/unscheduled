import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/send-notifications")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const [{ deliverQueuedPushes }, { deliverQueuedEmails }, { supabaseAdmin }] = await Promise.all([
      import("@/lib/push-notifications.server"), import("@/lib/email-notifications.server"), import("@/integrations/supabase/client.server"),
    ]);
    try {
      // Email is a second channel: its failure must never hide the device alerts that were sent.
      const pushes = await deliverQueuedPushes(supabaseAdmin);
      const emails = await deliverQueuedEmails(supabaseAdmin).catch(() => ({ sent: 0, failed: 0, error: true }));
      return Response.json({ ...pushes, emails }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return Response.json({ error: "Notifications were not sent." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  } } },
});
