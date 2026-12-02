import { describe, expect, it } from "vitest";
import { diagnosticInputSchema, isDiagnosticOperator } from "@/lib/testnet-diagnostics";

describe("operator-only testnet diagnostics", () => {
  it("allows administrators only, not members, vendors, staff, or moderators", () => {
    expect(isDiagnosticOperator(["member", "admin"])).toBe(true);
    for (const role of ["member", "vendor", "staff", "moderator"]) expect(isDiagnosticOperator([role])).toBe(false);
    expect(isDiagnosticOperator([])).toBe(false);
  });
  it("accepts pasted testnet node probe output with each selectable model", () => {
    for (const model of ["openai/gpt-6-astra", "openai/gpt-6.1-terra", "openai/gpt-6.2-sol"]) {
      expect(diagnosticInputSchema.parse({ model, output: 'HTTP 200 {"testnet":true,"height":100,"target_height":200}' }).model).toBe(model);
    }
  });
  it("rejects unapproved models", () => {
    expect(diagnosticInputSchema.safeParse({ model: "unapproved/model", output: "HTTP 200" }).success).toBe(false);
  });
  it("rejects empty and oversized output", () => {
    for (const output of ["  ", "x".repeat(16001)]) expect(diagnosticInputSchema.safeParse({ model: "openai/gpt-6-astra", output }).success).toBe(false);
  });
  it("blocks explicitly labeled wallet secrets and credentials", () => {
    for (const output of ["rpc-login user:pass", "Authorization: Bearer abc", "seed: word word", "private_key=abc", "password: abc", "view key: abc"]) {
      expect(diagnosticInputSchema.safeParse({ model: "openai/gpt-6-astra", output }).success).toBe(false);
    }
  });
});