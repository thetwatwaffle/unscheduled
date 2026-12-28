import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { CAPTION_WS_ORIGIN } from "@/lib/voice-captions";

const moderationAccessMiddleware = createMiddleware().server(async ({ next, request }) => {
  // Managed email endpoints verify their own callers, not member sessions.
  if (new URL(request.url).pathname.startsWith("/lovable/")) return next();
  const { ipIsBanned, sessionStatus } = await import("./lib/moderation.server");
  const path = new URL(request.url).pathname;
  // The status endpoint returns no identities or IP values and is needed to clear browser sessions.
  if (path === "/api/public/site-access") return next();
  // Managed cleanup authenticates its scheduler credential inside the handler;
  // it is not a member JWT and must not be subjected to member session checks.
  if (path === "/api/public/jobs/cleanup-market-images" || path === "/api/public/jobs/process-mainnet-orders") return next();
  const ipBanned = await ipIsBanned(request);
  if (ipBanned && path !== "/") {
    if (request.headers.get("accept")?.includes("text/html")) return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
    return Response.json({ error: "Access restricted to the landing page." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  if (path !== "/" && Boolean(request.headers.get("authorization"))) {
    const status = await sessionStatus(request, false, ipBanned);
    if (status.ipBanned || status.mutedUntil || status.accountBlocked) return Response.json({ error: status.mutedUntil ? "You have violated the rules and are muted for 24 hours." : status.reason === "lockdown" ? "Logins are temporarily paused." : "Account access restricted." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return next();
});

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  if (new URL(request.url).pathname.startsWith('/lovable/')) return next();
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => !new URL(ctx.request.url).pathname.startsWith('/lovable/') && ctx.handlerType === "serverFn",
});

const FALLBACK_BACKEND_ORIGIN = "https://c--0d16e1e4-c07f-454d-a880-745f76d983c6-prod.lovable.cloud";
/** The backend address the browser talks to, read at runtime so each environment allows its own. */
function backendOrigins() {
  let origin = FALLBACK_BACKEND_ORIGIN;
  // The browser-facing address comes first: in a draft the server reaches its backend by a private address.
  for (const value of [process.env["VITE_SUPABASE_URL"], import.meta.env?.["VITE_SUPABASE_URL"] as string | undefined, process.env["SUPABASE_URL"]]) {
    try { if (value) { origin = new URL(value).origin; break; } } catch { /* keep looking */ }
  }
  return { http: origin, ws: origin.replace(/^http/, "ws") };
}

// Tournament voice chat (Daily): its call code and signalling, on Daily's main and two fallback domains, as
// Daily's CSP guide lists them. The microphone and camera are allowed for this site only, and a member turns each on themselves.
const DAILY_HTTP = "https://*.daily.co https://*.dailywebrtc.com https://*.dailywebrtc.net";
// Live captions (Gladia): while a site owner has captions on, each member's browser sends its own voice to this one address.
const DAILY_WS = "wss://*.daily.co wss://*.dailywebrtc.com wss://*.dailywebrtc.net";

const securityHeadersMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  const response = result instanceof Response ? result : result.response;
  const headers = new Headers(response.headers);
  const backend = backendOrigins();
  // Stripe origins serve only the embedded card form on the outfit shop; nothing else may be framed.
  headers.set("Content-Security-Policy", `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com ${DAILY_HTTP}; frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: ${backend.http} https://*.stripe.com; media-src 'self' blob: ${backend.http}; connect-src 'self' blob: ${backend.http} ${backend.ws} https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com https://api.stripe.com ${DAILY_HTTP} ${DAILY_WS} https://prod-ks.pluot.blue ${CAPTION_WS_ORIGIN}; worker-src 'self' blob:; manifest-src 'self'`);
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), geolocation=(self), payment=(), usb=()");
  const outgoingResponse = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
  return result instanceof Response ? outgoingResponse : { ...result, response: outgoingResponse };
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, moderationAccessMiddleware, securityHeadersMiddleware],
}));
