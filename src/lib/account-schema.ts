import { z } from "zod";
import { EMERGENCY_PIN_PATTERN } from "./device-safety";

export function normalizeUsername(name: string) {
  return name.trim().toLowerCase();
}

export const USERNAME_CHANGE_LIMIT = 3;
export function remainingUsernameChanges(used: number) {
  return Math.max(0, USERNAME_CHANGE_LIMIT - used);
}

/** Only a candidate: the private saved emergency PIN must still be verified on the server. */
export function isEmergencyPinCandidate(password: string) {
  return EMERGENCY_PIN_PATTERN.test(password);
}

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(256),
  // Checked in the login handler so a bad reading gets a plain message; never stored.
  location: z.unknown().optional(),
});

export const changeUsernameSchema = z.object({
  username: z.string().trim().min(1, "Enter a login username.").max(80, "Use no more than 80 characters.")
    .refine(value => !value.includes("@") && !/[\u0000-\u001f\u007f]/.test(value), "Login usernames cannot contain @ or control characters.")
    .transform(normalizeUsername),
});

export const createMemberSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a display name.").max(80),
  password: z.string().min(12, "Use at least 12 characters.").max(72),
  discordUsername: z.string().trim().max(80).default(""),
}).refine((data) => !data.displayName.includes("@"), {
  path: ["displayName"], message: "Display names cannot contain @.",
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  password: z.string().min(12, "Use at least 12 characters.").max(72),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ["confirmPassword"], message: "Passwords do not match.",
});

export function isRealEmail(email: string | undefined | null) {
  return Boolean(email && !email.toLowerCase().endsWith(".invalid"));
}

export function canCreateMember(isAdmin: boolean) {
  return isAdmin === true;
}
export const securityLevels = ["admin", "moderator", "staff", "member"] as const;
export type SecurityLevel = (typeof securityLevels)[number];
export const securityLevelLabels: Record<SecurityLevel, string> = { admin: "Admin", moderator: "Mod", staff: "Staff", member: "Member" };
export const setSecurityLevelSchema = z.object({ userId: z.string().uuid(), level: z.enum(securityLevels) });

/** Highest level wins when an account holds several role rows. */
export function resolveSecurityLevel(roles: readonly string[]): SecurityLevel {
  return securityLevels.find((level) => roles.includes(level)) ?? "member";
}

/** Only admins change levels, and never their own (prevents locking out the last admin by accident). */
export function canChangeSecurityLevel(isAdmin: boolean, actorId: string, targetId: string) {
  return isAdmin === true && actorId !== targetId;
}

export const adminRenameMemberSchema = z.object({
  userId: z.string().uuid(),
  displayName: z.string().trim().min(1, "Enter a display name.").max(80, "Use no more than 80 characters.")
    .refine((value) => !value.includes("@"), "Display names cannot contain @."),
  username: changeUsernameSchema.shape.username,
});
export function canRenameMember(isAdmin: boolean) { return isAdmin; }

export const linkEmailSchema = z.string().trim().min(1, "Enter your email address.").max(254, "That email address is too long.")
  .email("Enter a valid email address.")
  .refine((value) => isRealEmail(value), "Enter a real email address you can open.");

/**
 * What the sign-in email prompt asks for: "required" until the member enters an address,
 * "awaiting" while that address is unconfirmed, "done" once a real address is linked.
 */
export function emailPromptState(email: string | null | undefined, pendingEmail: string | null | undefined) {
  if (isRealEmail(email)) return "done" as const;
  return isRealEmail(pendingEmail) ? "awaiting" as const : "required" as const;
}
