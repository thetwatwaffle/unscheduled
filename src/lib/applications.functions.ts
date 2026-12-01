import { createServerFn } from "@tanstack/react-start";
import { applicationSchema } from "./application-schema";

// Intentionally public: visitors can submit, but never read applications.
export const submitApplication = createServerFn({ method: "POST" })
  .inputValidator(applicationSchema)
  .handler(async ({ data }) => {
    const { getRequestIP } = await import('@tanstack/react-start/server');
    const { allowApplicationRequest } = await import('./application-rate-limit.server');
    if (!allowApplicationRequest(getRequestIP({ xForwardedFor: true }) || 'unknown')) {
      return { success: false, message: 'Too many submission attempts. Please try again in a few minutes.' };
    }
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
    // Only a newly saved application triggers a send; repeated request IDs cannot
    // send altered answers or duplicate notifications. Managed delivery retries
    // begin once the email API accepts the message.
    if (!error) {
      try {
        const { sendTemplateEmail } = await import('./email-templates/send-email');
        const result = await sendTemplateEmail('application-received', 'Admin@trshub.info', {
          templateData: { application: data, submittedAt: new Date().toISOString() },
          idempotencyKey: `application-received-${data.requestId}`,
          replyTo: data.email,
        });
        if (!result.sent) console.warn('Application notification recipient is suppressed. Application remains saved.');
      } catch (error) {
        // Never lose a saved application or expose applicant details in logs.
        const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'send_failed';
        console.error('Application notification failed; application remains saved.', { code });
      }
    }
    return { success: true, message: "Your application has been received." };
  });
