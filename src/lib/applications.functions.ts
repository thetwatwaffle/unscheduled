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
      age: Number(data.age),
      invited_by: data.invitedBy,
      discord_experience: data.discordExperience,
      reason: data.reason,
      contribution: data.contribution,
      opsec_meaning: data.opsecMeaning,
      rc_meaning: data.rcMeaning,
      rc_purchasing_experience: data.rcPurchasingExperience,
      dbg_account: data.dbgAccount,
      vendor_affiliation: data.vendorAffiliation,
      only_rule: data.onlyRule,
      rule_importance: data.ruleImportance,
      exposure_risk_understanding: data.exposureRiskUnderstanding,
      no_sharing_agreement: data.noSharingAgreement,
      offensive_language_comfort: data.offensiveLanguageComfort,
      three_warn_policy_agreement: data.threeWarnPolicyAgreement,
      staff_authority_understanding: data.staffAuthorityUnderstanding,
      agreement_statement: data.agreementStatement,
    });
    if (error && error.code !== "23505") {
      return { success: false, message: "Your application could not be saved. Please try again." };
    }
    return { success: true, message: "Your application has been received." };
  });
