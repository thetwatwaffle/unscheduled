import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

const KEYS = ["unread_feedback", "shipping_proofs_to_review", "open_disputes", "harm_reduction_exemption_requests", "locked_member_accounts"] as const;

export default defineTool({
  name: "admin_queue_counts",
  title: "Admin task counts",
  description: "Site owner only. Returns how many admin tasks are waiting (totals only, no names or content).",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated()) throw new ToolError("Not signed in.");
    const { data, error } = await supabaseForUser(ctx).rpc("mcp_admin_queue_counts");
    if (error) throw new ToolError("Owner access required.");
    const raw = (data ?? {}) as Record<string, unknown>;
    // Numbers only: anything else the database might return is dropped.
    const counts = Object.fromEntries(KEYS.map((key) => [key, Number(raw[key] ?? 0)]));
    return { content: [{ type: "text", text: JSON.stringify(counts) }], structuredContent: { counts } };
  },
});
