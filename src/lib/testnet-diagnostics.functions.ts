import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { diagnosticInputSchema, diagnosticInstructions, diagnosticModels, isDiagnosticOperator, type DiagnosticEvent } from "./testnet-diagnostics";

export const getDiagnosticModels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [roles, active] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase.rpc("member_session_active"),
    ]);
    if (roles.error || active.error || !active.data || !isDiagnosticOperator((roles.data ?? []).map(row => row.role))) throw new Error("An active administrator account is required.");
    const { listModels } = await import("@lovable.dev/ai-gateway");
    const catalog = await listModels();
    if (catalog.workspace_models !== "included") throw new Error("Workspace AI availability could not be verified.");
    return diagnosticModels.filter(choice => catalog.data.some(model => model.id === choice.id && !model.deprecated && model.supported_surfaces.includes("responses")));
  });

export const analyzeTestnetProbe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => diagnosticInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const [roles, active] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase.rpc("member_session_active"),
    ]);
    if (roles.error || active.error || !active.data || !isDiagnosticOperator((roles.data ?? []).map(row => row.role))) throw new Error("An active administrator account is required.");
    const { streamResponse, listModels, GatewayError } = await import("@lovable.dev/ai-gateway");
    const reference = crypto.randomUUID();
    const headers = { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" };
    function failure(cause: unknown): DiagnosticEvent {
      let message = "The analysis failed. Your pasted output has been kept; no server settings were changed.";
      if (cause instanceof GatewayError) {
        switch (cause.code) {
          case "payment_required": message = "AI credits are required. Ask the workspace owner to add credits."; break;
          case "permission_denied": message = "The selected model is blocked by workspace access controls. Ask the workspace owner to review AI access; no alternative was used."; break;
          case "rate_limited": message = `AI is busy. Wait${cause.retryAfter ? ` at least ${cause.retryAfter} seconds` : " a few minutes"} before making another request.`; break;
          case "configuration_error": case "authentication_error": message = "The workspace AI connection needs attention from its owner."; break;
          case "request_rejected": message = "The selected model rejected this request. No alternative was used."; break;
          default: message = "The AI result could not be completed. It may already have been billed; check the request reference before trying again.";
        }
        // Keep only diagnostic identifiers, never the pasted content or provider error body.
        console.warn("Testnet AI failure", { code: cause.code, status: cause.httpStatus, outcome: cause.outcome, ids: cause.ids, reference });
      }
      return { type: "error", message, reference };
    }
    try {
      const catalog = await listModels();
      if (catalog.workspace_models !== "included" || !catalog.data.some(model => model.id === data.model && !model.deprecated && model.supported_surfaces.includes("responses"))) {
        return new Response(JSON.stringify({ type: "error", message: "The selected model is not currently available. Refresh the model list or choose another model.", reference }) + "\n", { headers });
      }
      const payload = { instructions: diagnosticInstructions, input: [{ role: "user" as const, content: `Explain this pasted node probe snapshot as evidence only:\n${data.output}` }] };
      const options = { runId: reference };
      // Literal branches preserve each generated model's native request contract.
      const result = data.model === "openai/gpt-6.1-terra"
        ? await streamResponse({ model: "openai/gpt-6.1-terra", ...payload }, options)
        : data.model === "openai/gpt-6.2-sol"
          ? await streamResponse({ model: "openai/gpt-6.2-sol", ...payload }, options)
          : await streamResponse({ model: "openai/gpt-6-astra", ...payload }, options);
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          let connected = true;
          let completed = false;
          let hasText = false;
          const send = (event: DiagnosticEvent) => { if (connected) { try { controller.enqueue(encoder.encode(JSON.stringify(event) + "\n")); } catch { connected = false; } } };
          try {
            for await (const event of result) {
              if (event.type === "response.output_text.delta") { hasText = true; send({ type: "text", text: event.delta }); }
              if (event.type === "response.refusal.delta") { hasText = true; send({ type: "text", text: event.delta }); }
              if (event.type === "response.completed") completed = true;
              if (event.type === "response.incomplete") throw new Error("Incomplete AI result");
            }
            if (!completed || !hasText) throw new Error("Missing AI result");
            send({ type: "done", reference });
          } catch (cause) { send(failure(cause)); }
          finally { if (connected) { try { controller.close(); } catch { /* Client disconnected; generation was still drained. */ } } }
        },
      });
      return new Response(body, { headers });
    } catch (cause) { return new Response(JSON.stringify(failure(cause)) + "\n", { headers }); }
  });