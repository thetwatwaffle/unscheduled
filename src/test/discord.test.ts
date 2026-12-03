import { describe, expect, it } from "vitest";
import { announcementPayload, canManageDiscord, discordAnnouncementSchema } from "../lib/discord-schema";

const requestId = "bb567b81-efc2-4f78-b766-53fb94e3ade9";

describe("Discord administration", () => {
  it("requires active administrator access", () => {
    expect(canManageDiscord(true, true)).toBe(true);
    expect(canManageDiscord(false, true)).toBe(false);
    expect(canManageDiscord(true, false)).toBe(false);
    expect(canManageDiscord(false, false)).toBe(false);
  });
  it("accepts announcements only, not order or application notifications", () => {
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "Community update", requestId }).success).toBe(true);
    for (const kind of ["order", "application"]) {
      expect(discordAnnouncementSchema.safeParse({ kind, content: "Private update", requestId }).success).toBe(false);
    }
  });
  it("enforces Discord's 2000-character message limit", () => {
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "a".repeat(2000), requestId }).success).toBe(true);
    expect(discordAnnouncementSchema.safeParse({ kind: "announcement", content: "a".repeat(2001), requestId }).success).toBe(false);
  });
  it("uses the same nonce on retries and disables automatic mentions", () => {
    const data = discordAnnouncementSchema.parse({ kind: "announcement", content: "@everyone update", requestId });
    const payload = announcementPayload(data);
    expect(payload.nonce).toBe("bb567b81efc24f78b76653fb");
    expect(announcementPayload(data).nonce).toBe(payload.nonce);
    expect(payload.enforce_nonce).toBe(true);
    expect(payload.allowed_mentions.parse).toEqual([]);
  });
});