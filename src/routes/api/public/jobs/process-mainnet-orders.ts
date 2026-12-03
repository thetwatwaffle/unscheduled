import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/process-mainnet-orders")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const [{ processMainnetOrderDeadlines }, { supabaseAdmin }] = await Promise.all([
      import("@/lib/mainnet-order-settlement.server"), import("@/integrations/supabase/client.server"),
    ]);
    try {
      return Response.json(await processMainnetOrderDeadlines(supabaseAdmin), { headers: { "Cache-Control": "no-store" } });
    } catch {
      return Response.json({ error: "Real-XMR settlement did not complete; retry the same operations." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  } } },
});
