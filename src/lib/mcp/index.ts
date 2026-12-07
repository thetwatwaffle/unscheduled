import { auth, defineMcp } from "@lovable.dev/mcp-js";
import adminQueueCounts from "./tools/admin-queue-counts";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "trs-hub",
  title: "TRS hub",
  version: "0.1.0",
  instructions: "Read-only administrative totals for TRS hub. No member details, orders or messages are available.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [adminQueueCounts],
});
