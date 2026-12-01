import { createServerFn } from "@tanstack/react-start";
import { applicationSchema } from "./application-schema";

// Intentionally public: visitors can submit, but never read applications.
export const submitApplication = createServerFn({ method: "POST" })
  .inputValidator(applicationSchema)
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("membership_applications").insert({
      request_id: data.requestId,
      preferred_name: data.preferredName,
      discord_username: data.discordUsername,
      email: data.email,
      reason: data.reason,
      contribution: data.contribution,
    });
    if (error && error.code !== "23505") {
      return { success: false, message: "Your application could not be saved. Please try again." };
    }
    return { success: true, message: "Your application has been received." };
  });