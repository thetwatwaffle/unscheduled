import { z } from "zod";

const yesNo = (message: string) =>
  z.string().trim().min(1, message).refine(value => value === "yes" || value === "no", message);

const required = (message: string, max: number) => z.string().trim().min(1, message).max(max);

export const applicationSchema = z.object({
  requestId: z.uuid(),
  // Contact details
  preferredName: required("Enter your preferred name.", 100),
  discordUsername: required("Enter your Discord username.", 100),
  email: z.string().trim().email("Enter a valid email address.").max(255),
  age: z.string().trim().regex(/^\d{1,3}$/, "Enter your age as a number (numbers only).")
    .refine(value => Number(value) >= 18, "You must be 18 or older to apply.")
    .refine(value => Number(value) <= 120, "Enter your age as a number (numbers only)."),
  invitedBy: required("Tell us who invited you, or write 'no one'.", 200),
  discordExperience: required("Tell us how long you have used Discord.", 100),
  // Why you're here
  reason: required("Tell us why you would like to join.", 2000),
  contribution: z.string().trim().max(2000),
  // Knowledge & experience
  opsecMeaning: required("Tell us what OPSEC means.", 500),
  rcMeaning: required("Tell us what RC stands for.", 500),
  rcPurchasingExperience: required("Answer whether you have experience purchasing RCs from the CN or DW.", 500),
  dbgAccount: required("Tell us whether you have a DBG account, and your username if you do.", 200),
  vendorAffiliation: required("Tell us whether you are affiliated with any vendors.", 500),
  // Community rules
  onlyRule: required("Tell us what the only rule for this server was.", 500),
  ruleImportance: yesNo("Answer yes or no."),
  exposureRiskUnderstanding: yesNo("Answer yes or no."),
  noSharingAgreement: yesNo("Answer yes or no."),
  offensiveLanguageComfort: yesNo("Answer yes or no."),
  threeWarnPolicyAgreement: yesNo("Answer yes or no."),
  staffAuthorityUnderstanding: yesNo("Answer yes or no."),
  agreementStatement: required("Type the agreement line exactly as shown.", 300),
  acknowledgment: z.boolean().refine(value => value, "Please acknowledge the community’s purpose."),
  website: z.string().max(0, "Unable to submit this application."),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;
