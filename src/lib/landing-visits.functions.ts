import { createServerFn } from "@tanstack/react-start";
import { landingVisitSchema } from "./landing-visits";

/**
 * Public on purpose: the landing page calls it for every visitor. The address comes only from the
 * verified connecting-IP header, never from the caller, and nothing is returned about what was saved.
 */
export const recordLandingVisit = createServerFn({ method: "POST" })
  .inputValidator((d) => landingVisitSchema.parse(d))
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { normalizedVisitorIp } = await import("./moderation-schema");
    const request = getRequest();
    const ip = normalizedVisitorIp(request.headers);
    if (!ip) return { ok: true };
    const { visitNeedsSaving } = await import("./moderation.server");
    if (!visitNeedsSaving(`landing|${ip}`, Date.now())) return { ok: true };
    const { describeDevice } = await import("./login-history");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userAgent = request.headers.get("user-agent") ?? "";
    const { error } = await supabaseAdmin.rpc("record_landing_visit", { _ip: ip, _device: describeDevice(userAgent), _user_agent: userAgent.slice(0, 400), _details: data });
    if (error) console.error("Landing visit not saved");
    return { ok: true };
  });
