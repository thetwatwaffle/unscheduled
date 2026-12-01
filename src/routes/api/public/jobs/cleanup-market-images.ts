import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/cleanup-market-images")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const { cleanupUnusedMarketImages } = await import("@/lib/market-image-cleanup.server");
    return Response.json(await cleanupUnusedMarketImages(), { headers: { "Cache-Control": "no-store" } });
  } } },
});