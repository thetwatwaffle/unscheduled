import { z } from "zod";

export function normalizeUsername(name: string) {
  return name.trim().toLowerCase();
}

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(256),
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