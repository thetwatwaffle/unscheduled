import { describe, expect, it } from "vitest";
import { emailPromptState, linkEmailSchema, canCreateMember, changePasswordSchema, changeUsernameSchema, createMemberSchema, isRealEmail, normalizeUsername, remainingUsernameChanges } from "@/lib/account-schema";

describe("staff-created accounts", () => {
  it("allows three username changes per account and none after the third", () => {
    expect([0, 1, 2, 3, 4].map(remainingUsernameChanges)).toEqual([3, 2, 1, 0, 0]);
  });
  it("allows members to choose a normalized login username", () => {
    expect(changeUsernameSchema.parse({ username: " New Member 🧇 " }).username).toBe("new member 🧇");
  });
  it("rejects empty, email-shaped, oversized and control-character login usernames", () => {
    for (const username of [" ", "user@example.com", "x".repeat(81), "a\nb"]) expect(changeUsernameSchema.safeParse({ username }).success).toBe(false);
  });
  it("does not accept a target account in username changes", () => {
    expect(changeUsernameSchema.parse({ username: "new name", userId: "someone-else" })).toEqual({ username: "new name" });
  });
  it("allows only admins to create accounts", () => {
    expect(canCreateMember(false)).toBe(false);
    expect(canCreateMember(true)).toBe(true);
  });
  it("uses the member display name as the login name without dropping spaces or Unicode", () => {
    expect(normalizeUsername(" Professor Provolone ")).toBe("professor provolone");
    expect(normalizeUsername("🧇 Member")).toBe("🧇 member");
  });
  it("keeps account usernames unique regardless of case", () => {
    expect(normalizeUsername("Professor Provolone")).toBe(normalizeUsername("professor provolone"));
  });
  it("creates a member account without requiring an email address", () => {
    const result = createMemberSchema.safeParse({ displayName: "Professor Provolone", password: "Testing-only-password-123" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.discordUsername).toBe("");
  });
  it("does not accept an email address as a display-name credential", () => {
    expect(createMemberSchema.safeParse({ displayName: "other@example.com", password: "Testing-only-password-123" }).success).toBe(false);
  });
  it("requires the current password for a signed-in password change", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "", password: "New-testing-password-123", confirmPassword: "New-testing-password-123" }).success).toBe(false);
  });
  it("requires matching new passwords", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "Old-testing-password-123", password: "New-testing-password-123", confirmPassword: "Different-testing-password" }).success).toBe(false);
  });
  it("accepts a signed-in password change with the old password and matching new password", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "Old-testing-password-123", password: "New-testing-password-123", confirmPassword: "New-testing-password-123" }).success).toBe(true);
  });
  it("does not treat the initial account alias as a linked recovery email", () => {
    expect(isRealEmail("member@members.example.invalid")).toBe(false);
    expect(isRealEmail("")).toBe(false);
    expect(isRealEmail("member@example.com")).toBe(true);
  });
});
import { canChangeSecurityLevel, resolveSecurityLevel } from "@/lib/account-schema";
describe("security levels", () => {
  it("highest level wins", () => { expect(resolveSecurityLevel(["member", "staff", "moderator"])).toBe("moderator"); });
  it("defaults to member", () => { expect(resolveSecurityLevel([])).toBe("member"); });
  it("only admins change levels", () => { expect(canChangeSecurityLevel(false, "a", "b")).toBe(false); expect(canChangeSecurityLevel(true, "a", "b")).toBe(true); });
  it("admins cannot change their own level", () => { expect(canChangeSecurityLevel(true, "a", "a")).toBe(false); });
});

import { adminRenameMemberSchema as renameSchema, canRenameMember } from "@/lib/account-schema";
describe("admin member renames", () => {
  it("only admins can rename members", () => { expect(canRenameMember(true)).toBe(true); expect(canRenameMember(false)).toBe(false); });
  it("normalizes the login username and rejects @ in display names", () => {
    const id = "00000000-0000-4000-8000-000000000000";
    expect(renameSchema.parse({ userId: id, displayName: "New Name", username: " NewLogin " }).username).toBe("newlogin");
    expect(renameSchema.safeParse({ userId: id, displayName: "a@b", username: "x" }).success).toBe(false);
  });
});

describe("sign-in email prompt", () => {
  it("is required while the account only has its placeholder address", () => {
    expect(emailPromptState("member@members.example.invalid", "")).toBe("required");
    expect(emailPromptState("", null)).toBe("required");
  });
  it("waits for confirmation once an address is entered", () => {
    expect(emailPromptState("member@members.example.invalid", "me@example.com")).toBe("awaiting");
  });
  it("stops asking once a real address is linked", () => {
    expect(emailPromptState("me@example.com", "")).toBe("done");
  });
  it("rejects blank, malformed and placeholder addresses", () => {
    expect(linkEmailSchema.safeParse("  ").success).toBe(false);
    expect(linkEmailSchema.safeParse("not-an-email").success).toBe(false);
    expect(linkEmailSchema.safeParse("x@members.example.invalid").success).toBe(false);
    expect(linkEmailSchema.parse(" me@example.com ")).toBe("me@example.com");
  });
});
