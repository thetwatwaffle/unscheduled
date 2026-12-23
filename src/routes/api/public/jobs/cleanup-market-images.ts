import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/cleanup-market-images")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const { cleanupUnusedMarketImages } = await import("@/lib/market-image-cleanup.server");
    const { cleanupUnusedChatFiles } = await import("@/lib/chat-image-cleanup.server");
    // Both sweeps run even when one fails, so a market problem never leaves chat files behind.
    const [market, chat] = await Promise.allSettled([cleanupUnusedMarketImages(), cleanupUnusedChatFiles()]);
    if (market.status === "rejected" || chat.status === "rejected") return Response.json({ error: "Cleanup incomplete." }, { status: 500, headers: { "Cache-Control": "no-store" } });
    return Response.json({ removed: market.value.removed, chatFilesRemoved: chat.value.removed }, { headers: { "Cache-Control": "no-store" } });
  } } },
});