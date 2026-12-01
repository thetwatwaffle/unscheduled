import { z } from "zod";

export const applicationSchema = z.object({
  requestId: z.uuid(),
  preferredName: z.string().trim().min(1, "Enter your preferred name.").max(100),
  discordUsername: z.string().trim().min(1, "Enter your Discord username.").max(100),
  email: z.string().trim().email("Enter a valid email address.").max(255),
  reason: z.string().trim().min(1, "Tell us why you would like to join.").max(2000),
  contribution: z.string().trim().max(2000),
  acknowledgment: z.boolean().refine(value => value, "Please acknowledge the community’s purpose."),
  website: z.string().max(0, "Unable to submit this application."),
});

export type ApplicationInput = z.infer<typeof applicationSchema>;