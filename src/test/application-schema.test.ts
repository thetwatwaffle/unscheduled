import { describe, expect, it } from "vitest";
import { applicationSchema } from "@/lib/application-schema";

const valid = {
  requestId: "6dfe27b4-28fc-40bf-8ee9-7bc7de935ab9",
  preferredName: "Alex", discordUsername: "alex.community", email: "alex@example.com",
  reason: "I would like to learn and support others.", contribution: "", acknowledgment: true, website: "",
};
describe("Membership application validation", () => {
  it("accepts a complete application", () => expect(applicationSchema.safeParse(valid).success).toBe(true));
  it("rejects missing required details", () => expect(applicationSchema.safeParse({ ...valid, reason: " " }).success).toBe(false));
  it("rejects invalid contact details", () => expect(applicationSchema.safeParse({ ...valid, email: "not-email" }).success).toBe(false));
  it("rejects unacknowledged applications", () => expect(applicationSchema.safeParse({ ...valid, acknowledgment: false }).success).toBe(false));
  it("rejects excessive input", () => expect(applicationSchema.safeParse({ ...valid, reason: "x".repeat(2001) }).success).toBe(false));
  it("rejects honeypot submissions", () => expect(applicationSchema.safeParse({ ...valid, website: "spam" }).success).toBe(false));
});