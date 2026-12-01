import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/site-access")({ server: { handlers: {
  GET: async ({ request }) => {
    const { sessionStatus, recordVisitorIp } = await import("@/lib/moderation.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const status = await sessionStatus(request);
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (token && !status.ipBanned && !status.accountBlocked && !status.mutedUntil) {
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (data.user) await recordVisitorIp(data.user.id, request);
    }
    return Response.json(status, { headers: { "Cache-Control": "no-store" } });
  },
} } });
