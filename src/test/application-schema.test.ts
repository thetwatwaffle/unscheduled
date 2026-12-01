import { describe, expect, it } from "vitest";
import { applicationSchema } from "@/lib/application-schema";

const valid = {
  requestId: "6dfe27b4-28fc-40bf-8ee9-7bc7de935ab9",
  preferredName: "Alex", discordUsername: "alex.community", email: "alex@example.com",
  age: "27", invitedBy: "no one", discordExperience: "6 yrs",
  reason: "I would like to learn and support others.", contribution: "", acknowledgment: true, website: "",
  opsecMeaning: "Operating security: keeping personal details out of the open.",
  rcMeaning: "Research chemicals.",
  rcPurchasingExperience: "No, I have never purchased RCs.",
  dbgAccount: "No, I do not have a DBG account.",
  vendorAffiliation: "No, I am not affiliated with any vendors.",
  onlyRule: "Do not share the server or its details outside the community.",
  ruleImportance: "yes", exposureRiskUnderstanding: "yes", noSharingAgreement: "yes",
  offensiveLanguageComfort: "no", threeWarnPolicyAgreement: "yes", staffAuthorityUnderstanding: "yes",
  agreementStatement: "I, alex.community, understand and agree to all rules and follow all instructions I am given by Support Staff.",
};

describe("Membership application validation", () => {
  it("accepts a complete application", () => expect(applicationSchema.safeParse(valid).success).toBe(true));
  it("rejects missing required details", () => expect(applicationSchema.safeParse({ ...valid, reason: " " }).success).toBe(false));
  it("rejects invalid contact details", () => expect(applicationSchema.safeParse({ ...valid, email: "not-email" }).success).toBe(false));
  it("rejects unacknowledged applications", () => expect(applicationSchema.safeParse({ ...valid, acknowledgment: false }).success).toBe(false));
  it("rejects excessive input", () => expect(applicationSchema.safeParse({ ...valid, reason: "x".repeat(2001) }).success).toBe(false));
  it("rejects honeypot submissions", () => expect(applicationSchema.safeParse({ ...valid, website: "spam" }).success).toBe(false));
  it("requires a Discord username", () => expect(applicationSchema.safeParse({ ...valid, discordUsername: "" }).success).toBe(false));
  it("requires an answer to every screenshot question", () => expect(applicationSchema.safeParse({ ...valid, invitedBy: "" }).success).toBe(false));
  it("accepts 'no one' as the inviter", () => expect(applicationSchema.safeParse({ ...valid, invitedBy: "no one" }).success).toBe(true));
  it("requires yes or no on the rule questions", () => expect(applicationSchema.safeParse({ ...valid, ruleImportance: "" }).success).toBe(false));
  it("rejects answers that are not yes or no", () => expect(applicationSchema.safeParse({ ...valid, noSharingAgreement: "maybe" }).success).toBe(false));
  it("requires age as a number", () => expect(applicationSchema.safeParse({ ...valid, age: "twenty" }).success).toBe(false));
  it("requires applicants to be 18 or older", () => expect(applicationSchema.safeParse({ ...valid, age: "17" }).success).toBe(false));
  it("accepts an 18 year old applicant", () => expect(applicationSchema.safeParse({ ...valid, age: "18" }).success).toBe(true));
  it("requires the typed agreement line", () => expect(applicationSchema.safeParse({ ...valid, agreementStatement: "  " }).success).toBe(false));
});
